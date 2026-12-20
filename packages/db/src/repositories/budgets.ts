import {
  assertCurrencyCode,
  decimal,
  decimalToString,
  isDecimal,
  isMoney,
  money,
  signDecimal,
  type Decimal,
  type Money,
} from "@fairhour/money";
import { and, asc, eq, gt, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { budgets } from "../schema/budgets.ts";
import { writeAudit } from "./audit.ts";
import { WorkspaceRepository } from "./base.ts";
import type { ArchiveFields, AuditFields, Id, JsonObject, ListOptions } from "./context.ts";
import { toRepositoryError } from "./errors.ts";

export type BudgetKind = "hours" | "amount";

const decimalValueSchema = z.custom<Decimal>((value) => isDecimal(value), {
  error: "Expected an exact Decimal",
});
const moneyValueSchema = z.custom<Money>((value) => isMoney(value), {
  error: "Expected an exact Money",
});

/** A project budget in hours (whole seconds) or in money. */
export interface Budget extends AuditFields, ArchiveFields {
  readonly id: Id;
  readonly workspaceId: Id;
  readonly projectId: Id;
  readonly kind: BudgetKind;
  readonly seconds: bigint | null;
  readonly amount: Money | null;
  readonly thresholds: readonly Decimal[];
}

export interface UpsertBudgetInput {
  readonly projectId: Id;
  readonly kind: BudgetKind;
  readonly seconds?: bigint;
  readonly amount?: Money;
  readonly thresholds?: readonly Decimal[];
}

const upsertBudgetInputSchema = z
  .object({
    projectId: z.uuid(),
    kind: z.enum(["hours", "amount"]),
    seconds: z.bigint().optional(),
    amount: moneyValueSchema.optional(),
    thresholds: z.array(decimalValueSchema).min(1).optional(),
  })
  .superRefine((input, ctx) => {
    if (input.kind === "hours") {
      if (input.seconds === undefined || input.seconds <= 0n) {
        ctx.addIssue({
          code: "custom",
          path: ["seconds"],
          message: "An hours budget needs a positive number of seconds",
        });
      }
      if (input.amount !== undefined) {
        ctx.addIssue({ code: "custom", path: ["amount"], message: "An hours budget has no money" });
      }
    } else {
      if (input.amount === undefined || input.amount.amount <= 0n) {
        ctx.addIssue({
          code: "custom",
          path: ["amount"],
          message: "An amount budget needs positive money",
        });
      }
      if (input.seconds !== undefined) {
        ctx.addIssue({
          code: "custom",
          path: ["seconds"],
          message: "An amount budget has no hours",
        });
      }
    }
    for (const [index, threshold] of (input.thresholds ?? []).entries()) {
      if (signDecimal(threshold) <= 0) {
        ctx.addIssue({
          code: "custom",
          path: ["thresholds", index],
          message: "Every threshold must be positive",
        });
      }
    }
  });

const budgetListOptionsSchema = z.object({
  limit: z.number().int().min(1).max(200).optional(),
  cursor: z.uuid().optional(),
  includeArchived: z.boolean().optional(),
  projectId: z.uuid().optional(),
});

function toBudget(row: typeof budgets.$inferSelect): Budget {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    projectId: row.projectId,
    kind: row.kind === "hours" ? "hours" : "amount",
    seconds: row.seconds,
    amount:
      row.amountMinor === null
        ? null
        : money(row.amountMinor, assertCurrencyCode(row.amountCurrency ?? "")),
    thresholds: row.thresholds.map((value) => decimal(value)),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    createdBy: row.createdBy,
    updatedBy: row.updatedBy,
    archivedAt: row.archivedAt?.toISOString() ?? null,
    archivedBy: row.archivedBy,
  };
}

function auditSnapshot(budget: Budget): JsonObject {
  return {
    id: budget.id,
    projectId: budget.projectId,
    kind: budget.kind,
    seconds: budget.seconds === null ? null : budget.seconds.toString(),
    amount:
      budget.amount === null
        ? null
        : { amount: budget.amount.amount.toString(), currency: budget.amount.currency },
    thresholds: budget.thresholds.map((threshold) => decimalToString(threshold)),
    archivedAt: budget.archivedAt,
  };
}

function snapshotChanges(before: JsonObject, after: JsonObject): string[] {
  return Object.keys(after).filter(
    (key) => JSON.stringify(before[key] ?? null) !== JSON.stringify(after[key] ?? null),
  );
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

/** One active budget per project, in hours or in money. */
export class BudgetsRepository extends WorkspaceRepository {
  async list(options: ListOptions & { readonly projectId?: Id } = {}): Promise<readonly Budget[]> {
    const parsed = budgetListOptionsSchema.parse(options);
    const limit = Math.min(parsed.limit ?? 50, 200);
    const conditions = [eq(budgets.workspaceId, this.ctx.workspaceId)];
    if (parsed.includeArchived !== true) conditions.push(isNull(budgets.archivedAt));
    if (parsed.projectId !== undefined) conditions.push(eq(budgets.projectId, parsed.projectId));
    if (parsed.cursor !== undefined) conditions.push(gt(budgets.id, parsed.cursor));

    const rows = await this.db
      .select()
      .from(budgets)
      .where(and(...conditions))
      .orderBy(asc(budgets.id))
      .limit(limit);
    return rows.map(toBudget);
  }

  async get(id: Id): Promise<Budget | null> {
    const [row] = await this.db
      .select()
      .from(budgets)
      .where(this.tenantWhere(budgets, z.uuid().parse(id)))
      .limit(1);
    return row === undefined ? null : toBudget(row);
  }

  async getForProject(projectId: Id): Promise<Budget | null> {
    const [row] = await this.db
      .select()
      .from(budgets)
      .where(
        and(
          eq(budgets.workspaceId, this.ctx.workspaceId),
          eq(budgets.projectId, z.uuid().parse(projectId)),
          isNull(budgets.archivedAt),
        ),
      )
      .limit(1);
    return row === undefined ? null : toBudget(row);
  }

  async upsert(input: UpsertBudgetInput): Promise<Budget> {
    const parsed = upsertBudgetInputSchema.parse(input);
    const seconds = parsed.kind === "hours" ? (parsed.seconds ?? null) : null;
    const amountMinor = parsed.kind === "amount" ? (parsed.amount?.amount ?? null) : null;
    const amountCurrency = parsed.kind === "amount" ? (parsed.amount?.currency ?? null) : null;
    const thresholds = parsed.thresholds?.map(decimalToString);

    return mapWriteError(() =>
      this.db.transaction(async (tx) => {
        const [existing] = await tx
          .select()
          .from(budgets)
          .where(
            and(
              eq(budgets.workspaceId, this.ctx.workspaceId),
              eq(budgets.projectId, parsed.projectId),
              isNull(budgets.archivedAt),
            ),
          )
          .for("update")
          .limit(1);
        const setValues: Partial<typeof budgets.$inferInsert> = {
          kind: parsed.kind,
          seconds,
          amountMinor,
          amountCurrency,
          updatedAt: new Date(),
          updatedBy: this.ctx.userId,
        };
        if (thresholds !== undefined) setValues.thresholds = thresholds;

        const values: typeof budgets.$inferInsert = {
          workspaceId: this.ctx.workspaceId,
          projectId: parsed.projectId,
          kind: parsed.kind,
          seconds,
          amountMinor,
          amountCurrency,
          createdBy: this.ctx.userId,
          updatedBy: this.ctx.userId,
        };
        if (thresholds !== undefined) values.thresholds = thresholds;

        const [upserted] = await tx
          .insert(budgets)
          .values(values)
          .onConflictDoUpdate({
            target: [budgets.workspaceId, budgets.projectId],
            targetWhere: sql`${budgets.archivedAt} IS NULL`,
            set: setValues,
          })
          .returning();
        const row = this.requireRow(upserted, "budget", parsed.projectId);
        const after = toBudget(row);
        if (existing === undefined) {
          await writeAudit(tx, this.ctx, {
            action: "budget.created",
            entityType: "budget",
            entityId: after.id,
            diff: { after: auditSnapshot(after) },
          });
        } else {
          const before = toBudget(existing);
          await writeAudit(tx, this.ctx, {
            action: "budget.updated",
            entityType: "budget",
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

  async archive(id: Id): Promise<Budget> {
    const parsedId = z.uuid().parse(id);
    return mapWriteError(() =>
      this.db.transaction(async (tx) => {
        const [existing] = await tx
          .select()
          .from(budgets)
          .where(this.tenantWhere(budgets, parsedId))
          .for("update")
          .limit(1);
        const before = toBudget(this.requireRow(existing, "budget", parsedId));
        const [row] = await tx
          .update(budgets)
          .set({
            archivedAt: new Date(),
            archivedBy: this.ctx.userId,
            updatedAt: new Date(),
            updatedBy: this.ctx.userId,
          })
          .where(this.tenantWhere(budgets, parsedId))
          .returning();
        const after = toBudget(this.requireRow(row, "budget", parsedId));
        await writeAudit(tx, this.ctx, {
          action: "budget.archived",
          entityType: "budget",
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
        const [row] = await tx
          .delete(budgets)
          .where(this.tenantWhere(budgets, parsedId))
          .returning();
        const before = toBudget(this.requireRow(row, "budget", parsedId));
        await writeAudit(tx, this.ctx, {
          action: "budget.deleted",
          entityType: "budget",
          entityId: parsedId,
          diff: { before: auditSnapshot(before) },
        });
      }),
    );
  }
}
