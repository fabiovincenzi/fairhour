import {
  MissingRateError,
  resolveRate,
  type RateExchange,
  type RateUnit,
  type ResolvedRate,
  type UnitRate,
} from "@fairhour/core";
import {
  assertCurrencyCode,
  decimal,
  decimalToString,
  isDecimal,
  price,
  type Decimal,
} from "@fairhour/money";
import { currencyCodeSchema } from "@fairhour/money/zod";
import { and, asc, eq, gt, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { rates } from "../schema/rates.ts";
import { writeAudit } from "./audit.ts";
import { WorkspaceRepository } from "./base.ts";
import type { ArchiveFields, AuditFields, Id, JsonObject, ListOptions } from "./context.ts";
import { toRepositoryError } from "./errors.ts";

export type RateScope = "workspace" | "client" | "project" | "task";

export const rateScopeSchema = z.enum(["workspace", "client", "project", "task"]);
export const rateUnitSchema = z.enum(["hour", "day"]);

const decimalValueSchema = z.custom<Decimal>((value) => isDecimal(value), {
  error: "Expected an exact Decimal",
});

/** A rate as configured on the workspace, a client, a project or a task. */
export interface Rate extends AuditFields, ArchiveFields {
  readonly id: Id;
  readonly workspaceId: Id;
  readonly scope: RateScope;
  readonly clientId: Id | null;
  readonly projectId: Id | null;
  readonly taskId: Id | null;
  readonly unit: RateUnit;
  /** Major units as an exact decimal string-backed `Decimal` (`numeric(20,8)`). */
  readonly amount: Decimal;
  readonly currency: string;
}

export interface SetRateInput {
  readonly scope: RateScope;
  readonly clientId?: Id | null;
  readonly projectId?: Id | null;
  readonly taskId?: Id | null;
  readonly unit: RateUnit;
  readonly amount: Decimal;
  readonly currency: string;
}

const setRateInputSchema = z
  .object({
    scope: rateScopeSchema,
    clientId: z.uuid().nullable().optional(),
    projectId: z.uuid().nullable().optional(),
    taskId: z.uuid().nullable().optional(),
    unit: rateUnitSchema,
    amount: decimalValueSchema,
    currency: currencyCodeSchema,
  })
  .superRefine((input, ctx) => {
    const targetCount = [input.clientId, input.projectId, input.taskId].filter(
      (value) => value !== null && value !== undefined,
    ).length;
    if (input.scope === "workspace" && targetCount !== 0) {
      ctx.addIssue({ code: "custom", message: "A workspace rate has no target" });
    }
    if (input.scope === "client" && (input.clientId === null || input.clientId === undefined)) {
      ctx.addIssue({ code: "custom", path: ["clientId"], message: "A client rate needs a client" });
    }
    if (input.scope === "project" && (input.projectId === null || input.projectId === undefined)) {
      ctx.addIssue({
        code: "custom",
        path: ["projectId"],
        message: "A project rate needs a project",
      });
    }
    if (input.scope === "task" && (input.taskId === null || input.taskId === undefined)) {
      ctx.addIssue({ code: "custom", path: ["taskId"], message: "A task rate needs a task" });
    }
  });

const resolveRateInputSchema = z.object({
  clientId: z.uuid(),
  projectId: z.uuid().nullable().optional(),
  taskId: z.uuid().nullable().optional(),
  unit: rateUnitSchema,
  currency: currencyCodeSchema.optional(),
  exchangeRates: z
    .array(z.object({ from: currencyCodeSchema, rate: decimalValueSchema }))
    .optional(),
});

const rateListOptionsSchema = z.object({
  limit: z.number().int().min(1).max(200).optional(),
  cursor: z.uuid().optional(),
  includeArchived: z.boolean().optional(),
  scope: rateScopeSchema.optional(),
});

function toRate(row: typeof rates.$inferSelect): Rate {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    scope: rateScopeSchema.parse(row.scope),
    clientId: row.clientId,
    projectId: row.projectId,
    taskId: row.taskId,
    unit: rateUnitSchema.parse(row.unit),
    amount: decimal(row.amount),
    currency: assertCurrencyCode(row.currency),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    createdBy: row.createdBy,
    updatedBy: row.updatedBy,
    archivedAt: row.archivedAt?.toISOString() ?? null,
    archivedBy: row.archivedBy,
  };
}

function auditSnapshot(rate: Rate): JsonObject {
  return {
    id: rate.id,
    scope: rate.scope,
    clientId: rate.clientId,
    projectId: rate.projectId,
    taskId: rate.taskId,
    unit: rate.unit,
    amount: decimalToString(rate.amount),
    currency: rate.currency,
    archivedAt: rate.archivedAt,
  };
}

function snapshotChanges(before: JsonObject, after: JsonObject): string[] {
  return Object.keys(after).filter(
    (key) => JSON.stringify(before[key] ?? null) !== JSON.stringify(after[key] ?? null),
  );
}

function asUnitRate(rate: Rate): UnitRate {
  return {
    unit: rate.unit,
    price: price(decimalToString(rate.amount), assertCurrencyCode(rate.currency)),
  };
}

async function mapWriteError<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation();
  } catch (error) {
    // Drizzle wraps driver failures in a query error; the Postgres error is its cause.
    let current: unknown = error;
    for (let depth = 0; depth < 5; depth += 1) {
      const mapped = toRepositoryError(current);
      if (mapped !== null) throw mapped;
      if (!(current instanceof Error)) break;
      current = current.cause;
    }
    throw error;
  }
}

/** Rates at workspace, client, project and task level, plus rate resolution through `@fairhour/core`. */
export class RatesRepository extends WorkspaceRepository {
  async list(options: ListOptions & { readonly scope?: RateScope } = {}): Promise<readonly Rate[]> {
    const parsed = rateListOptionsSchema.parse(options);
    const limit = Math.min(parsed.limit ?? 50, 200);
    const conditions = [eq(rates.workspaceId, this.ctx.workspaceId)];
    if (parsed.includeArchived !== true) conditions.push(isNull(rates.archivedAt));
    if (parsed.scope !== undefined) conditions.push(eq(rates.scope, parsed.scope));
    if (parsed.cursor !== undefined) conditions.push(gt(rates.id, parsed.cursor));

    const rows = await this.db
      .select()
      .from(rates)
      .where(and(...conditions))
      .orderBy(asc(rates.id))
      .limit(limit);
    return rows.map(toRate);
  }

  async get(id: Id): Promise<Rate | null> {
    const [row] = await this.db
      .select()
      .from(rates)
      .where(this.tenantWhere(rates, z.uuid().parse(id)))
      .limit(1);
    return row === undefined ? null : toRate(row);
  }

  /** Upserts the one active rate for this target and unit. */
  async set(input: SetRateInput): Promise<Rate> {
    const parsed = setRateInputSchema.parse(input);
    const targetColumn =
      parsed.scope === "client"
        ? rates.clientId
        : parsed.scope === "project"
          ? rates.projectId
          : parsed.scope === "task"
            ? rates.taskId
            : null;
    const targetWhere =
      parsed.scope === "workspace"
        ? sql`${rates.scope} = 'workspace' AND ${rates.archivedAt} IS NULL`
        : parsed.scope === "client"
          ? sql`${rates.scope} = 'client' AND ${rates.archivedAt} IS NULL`
          : parsed.scope === "project"
            ? sql`${rates.scope} = 'project' AND ${rates.archivedAt} IS NULL`
            : sql`${rates.scope} = 'task' AND ${rates.archivedAt} IS NULL`;
    const conflictTarget =
      targetColumn === null
        ? [rates.workspaceId, rates.unit]
        : [rates.workspaceId, targetColumn, rates.unit];
    const activeConditions = [
      eq(rates.workspaceId, this.ctx.workspaceId),
      eq(rates.scope, parsed.scope),
      eq(rates.unit, parsed.unit),
      isNull(rates.archivedAt),
    ];
    if (parsed.scope === "client" && parsed.clientId !== undefined && parsed.clientId !== null) {
      activeConditions.push(eq(rates.clientId, parsed.clientId));
    }
    if (parsed.scope === "project" && parsed.projectId !== undefined && parsed.projectId !== null) {
      activeConditions.push(eq(rates.projectId, parsed.projectId));
    }
    if (parsed.scope === "task" && parsed.taskId !== undefined && parsed.taskId !== null) {
      activeConditions.push(eq(rates.taskId, parsed.taskId));
    }

    return mapWriteError(() =>
      this.db.transaction(async (tx) => {
        const [existing] = await tx
          .select()
          .from(rates)
          .where(and(...activeConditions))
          .for("update")
          .limit(1);
        const [inserted] = await tx
          .insert(rates)
          .values({
            workspaceId: this.ctx.workspaceId,
            scope: parsed.scope,
            clientId: parsed.scope === "client" ? (parsed.clientId ?? null) : null,
            projectId: parsed.scope === "project" ? (parsed.projectId ?? null) : null,
            taskId: parsed.scope === "task" ? (parsed.taskId ?? null) : null,
            unit: parsed.unit,
            amount: decimalToString(parsed.amount),
            currency: parsed.currency,
            createdBy: this.ctx.userId,
            updatedBy: this.ctx.userId,
          })
          .onConflictDoUpdate({
            target: conflictTarget,
            targetWhere,
            set: {
              amount: decimalToString(parsed.amount),
              currency: parsed.currency,
              updatedAt: new Date(),
              updatedBy: this.ctx.userId,
            },
          })
          .returning();
        const row = this.requireRow(inserted, "rate", `${parsed.scope}:${parsed.unit}`);
        const after = toRate(row);
        if (existing === undefined) {
          await writeAudit(tx, this.ctx, {
            action: "rate.created",
            entityType: "rate",
            entityId: after.id,
            diff: { after: auditSnapshot(after) },
          });
        } else {
          const before = toRate(existing);
          await writeAudit(tx, this.ctx, {
            action: "rate.updated",
            entityType: "rate",
            entityId: after.id,
            diff: {
              before: auditSnapshot(before),
              after: auditSnapshot(after),
              changed: snapshotChanges(auditSnapshot(before), auditSnapshot(after)),
            },
          });
        }
        return after;
      }),
    );
  }
  async archive(id: Id): Promise<Rate> {
    const parsedId = z.uuid().parse(id);
    return mapWriteError(() =>
      this.db.transaction(async (tx) => {
        const [existing] = await tx
          .select()
          .from(rates)
          .where(this.tenantWhere(rates, parsedId))
          .for("update")
          .limit(1);
        const before = toRate(this.requireRow(existing, "rate", parsedId));
        const [row] = await tx
          .update(rates)
          .set({
            archivedAt: new Date(),
            archivedBy: this.ctx.userId,
            updatedAt: new Date(),
            updatedBy: this.ctx.userId,
          })
          .where(this.tenantWhere(rates, parsedId))
          .returning();
        const after = toRate(this.requireRow(row, "rate", parsedId));
        await writeAudit(tx, this.ctx, {
          action: "rate.archived",
          entityType: "rate",
          entityId: parsedId,
          diff: {
            before: auditSnapshot(before),
            after: auditSnapshot(after),
            changed: ["archivedAt"],
          },
        });
        return after;
      }),
    );
  }

  async delete(id: Id): Promise<void> {
    const parsedId = z.uuid().parse(id);
    await mapWriteError(() =>
      this.db.transaction(async (tx) => {
        const [row] = await tx.delete(rates).where(this.tenantWhere(rates, parsedId)).returning();
        const before = toRate(this.requireRow(row, "rate", parsedId));
        await writeAudit(tx, this.ctx, {
          action: "rate.deleted",
          entityType: "rate",
          entityId: parsedId,
          diff: { before: auditSnapshot(before) },
        });
      }),
    );
  }

  /** Loads the four levels and delegates to `resolveRate` from `@fairhour/core`. */
  async resolve(input: {
    readonly clientId: Id;
    readonly projectId?: Id | null;
    readonly taskId?: Id | null;
    readonly unit: RateUnit;
    readonly currency?: string;
    readonly exchangeRates?: readonly RateExchange[];
  }): Promise<ResolvedRate> {
    const parsed = resolveRateInputSchema.parse(input);
    const rows = await this.db
      .select()
      .from(rates)
      .where(
        and(
          eq(rates.workspaceId, this.ctx.workspaceId),
          eq(rates.unit, parsed.unit),
          isNull(rates.archivedAt),
        ),
      );
    const active = rows.map(toRate);

    const workspaceRate = active.find((rate) => rate.scope === "workspace");
    if (workspaceRate === undefined) throw new MissingRateError(parsed.unit);

    const clientRate = active.find(
      (rate) => rate.scope === "client" && rate.clientId === parsed.clientId,
    );
    const projectRate =
      parsed.projectId === undefined || parsed.projectId === null
        ? undefined
        : active.find((rate) => rate.scope === "project" && rate.projectId === parsed.projectId);
    const taskRate =
      parsed.taskId === undefined || parsed.taskId === null
        ? undefined
        : active.find((rate) => rate.scope === "task" && rate.taskId === parsed.taskId);

    return resolveRate({
      unit: parsed.unit,
      task: taskRate === undefined ? null : asUnitRate(taskRate),
      project: projectRate === undefined ? null : asUnitRate(projectRate),
      client: clientRate === undefined ? null : asUnitRate(clientRate),
      workspace: asUnitRate(workspaceRate),
      ...(parsed.currency === undefined ? {} : { currency: parsed.currency }),
      ...(parsed.exchangeRates === undefined ? {} : { exchangeRates: parsed.exchangeRates }),
    });
  }
}
