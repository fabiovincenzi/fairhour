import {
  assertCurrencyCode,
  decimal,
  decimalToString,
  isCurrencyCode,
  isDecimal,
  isMoney,
  money,
} from "@fairhour/money";
import type { Decimal, Money } from "@fairhour/money";
import { and, asc, eq, ilike, isNull, or, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import { clients } from "../schema/clients.ts";
import { projects } from "../schema/projects.ts";
import { writeAudit } from "./audit.ts";
import { WorkspaceRepository } from "./base.ts";
import type {
  ArchiveFields,
  AuditFields,
  Id,
  JsonObject,
  ListOptions,
  LocalDate,
  New,
  Page,
  Patch,
  WorkspaceContext,
} from "./context.ts";
import { ReferencedRowError, toRepositoryError } from "./errors.ts";
import {
  billingModeSchema,
  roundingDirectionSchema,
  roundingKindSchema,
  roundingScopeSchema,
} from "./clients.ts";
import type { BillingMode, RoundingDirection, RoundingKind, RoundingScope } from "./clients.ts";

/** A project of the workspace, always attached to one client. */
export interface Project extends AuditFields, ArchiveFields {
  readonly id: Id;
  readonly workspaceId: Id;
  readonly clientId: Id;
  readonly name: string;
  readonly code: string | null;
  readonly description: string | null;
  readonly currency: string;
  readonly billingMode: BillingMode;
  readonly fixedAmount: Money | null;
  readonly hoursPerDay: Decimal | null;
  readonly halfDayMaxHours: Decimal | null;
  readonly roundingKind: RoundingKind;
  readonly roundingMinutes: number | null;
  readonly roundingDirection: RoundingDirection | null;
  readonly roundingScope: RoundingScope;
  readonly isBillable: boolean;
  readonly color: string | null;
  readonly startsOn: LocalDate | null;
  readonly endsOn: LocalDate | null;
}

export interface ProjectListOptions extends ListOptions {
  readonly clientId?: Id;
  /** Matches the project name or code, case-insensitively. */
  readonly query?: string;
}

const currencySchema = z
  .string()
  .refine(isCurrencyCode, { error: "Expected a supported ISO 4217 currency code" });
const namingSchema = z.string().min(1).max(120);
const decimalSchema = z.custom<Decimal>(isDecimal);
const moneySchema = z.custom<Money>(isMoney);
const nullableText = z.string().nullable();
const roundingMinutesSchema = z.union([z.literal(6), z.literal(15), z.literal(30)]).nullable();
const dateSchema = z.iso.date().nullable();

const projectObjectSchema = z.object({
  clientId: z.uuid(),
  name: namingSchema,
  code: nullableText,
  description: nullableText,
  currency: currencySchema,
  billingMode: billingModeSchema,
  fixedAmount: moneySchema.nullable(),
  hoursPerDay: decimalSchema.nullable(),
  halfDayMaxHours: decimalSchema.nullable(),
  roundingKind: roundingKindSchema,
  roundingMinutes: roundingMinutesSchema,
  roundingDirection: roundingDirectionSchema.nullable(),
  roundingScope: roundingScopeSchema,
  isBillable: z.boolean(),
  color: nullableText,
  startsOn: dateSchema,
  endsOn: dateSchema,
});

/**
 * Validation for creating a project. The billing mode, its required amount/hours, a step
 * rounding's minutes/direction and the date range are checked here as well as by the database.
 */
export const newProjectSchema = projectObjectSchema.superRefine((value, ctx) => {
  if (value.billingMode === "fixed" && value.fixedAmount === null) {
    ctx.addIssue({
      code: "custom",
      message: "A fixed-price project requires a fixed amount",
      path: ["fixedAmount"],
    });
  }
  if (value.billingMode === "day-rate") {
    if (value.hoursPerDay === null) {
      ctx.addIssue({
        code: "custom",
        message: "A day-rate project requires hours per day",
        path: ["hoursPerDay"],
      });
    }
    if (value.halfDayMaxHours === null) {
      ctx.addIssue({
        code: "custom",
        message: "A day-rate project requires the half-day maximum hours",
        path: ["halfDayMaxHours"],
      });
    }
  }
  if (value.roundingKind === "step") {
    if (value.roundingMinutes === null) {
      ctx.addIssue({
        code: "custom",
        message: "Step rounding requires the rounding minutes",
        path: ["roundingMinutes"],
      });
    }
    if (value.roundingDirection === null) {
      ctx.addIssue({
        code: "custom",
        message: "Step rounding requires a rounding direction",
        path: ["roundingDirection"],
      });
    }
  }
  if (value.startsOn !== null && value.endsOn !== null && value.endsOn < value.startsOn) {
    ctx.addIssue({
      code: "custom",
      message: "The end date cannot be before the start date",
      path: ["endsOn"],
    });
  }
});

/**
 * Validation for an update; every field is optional but unknown keys are stripped. Cross-field
 * invariants cannot be checked here because a partial patch does not see the stored row, so the
 * database `CHECK` constraints reject an invalid combination with `ConstraintViolationError`.
 */
export const projectPatchSchema = projectObjectSchema.partial();

type ProjectRow = typeof projects.$inferSelect;
type ProjectPatchInput = z.infer<typeof projectPatchSchema>;

const DEFAULT_PAGE_SIZE = 50;
const MAX_PAGE_SIZE = 200;

const cursorSchema = z.object({ name: z.string(), id: z.uuid() });

async function guard<T>(operation: () => Promise<T>): Promise<T> {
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

function pageLimit(limit: number | undefined): number {
  if (limit === undefined || !Number.isFinite(limit)) return DEFAULT_PAGE_SIZE;
  return Math.min(Math.max(Math.trunc(limit), 1), MAX_PAGE_SIZE);
}

function encodeCursor(row: { readonly name: string; readonly id: string }): string {
  return Buffer.from(JSON.stringify({ name: row.name, id: row.id }), "utf8").toString("base64url");
}

function decodeCursor(cursor: string): { readonly name: string; readonly id: string } {
  const parsed: unknown = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8"));
  return cursorSchema.parse(parsed);
}

function toProject(row: ProjectRow): Project {
  const fixedAmount =
    row.fixedAmountMinor !== null && row.fixedAmountCurrency !== null
      ? money(row.fixedAmountMinor, assertCurrencyCode(row.fixedAmountCurrency))
      : null;

  return {
    id: row.id,
    workspaceId: row.workspaceId,
    clientId: row.clientId,
    name: row.name,
    code: row.code,
    description: row.description,
    currency: row.currency,
    billingMode: billingModeSchema.parse(row.billingMode),
    fixedAmount,
    hoursPerDay: row.hoursPerDay === null ? null : decimal(row.hoursPerDay),
    halfDayMaxHours: row.halfDayMaxHours === null ? null : decimal(row.halfDayMaxHours),
    roundingKind: roundingKindSchema.parse(row.roundingKind),
    roundingMinutes: row.roundingMinutes,
    roundingDirection:
      row.roundingDirection === null ? null : roundingDirectionSchema.parse(row.roundingDirection),
    roundingScope: roundingScopeSchema.parse(row.roundingScope),
    isBillable: row.isBillable,
    color: row.color,
    startsOn: row.startsOn,
    endsOn: row.endsOn,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    createdBy: row.createdBy,
    updatedBy: row.updatedBy,
    archivedAt: row.archivedAt === null ? null : row.archivedAt.toISOString(),
    archivedBy: row.archivedBy,
  };
}

function auditSnapshot(project: Project): JsonObject {
  return {
    id: project.id,
    clientId: project.clientId,
    currency: project.currency,
    billingMode: project.billingMode,
    fixedAmount:
      project.fixedAmount === null
        ? null
        : { amount: project.fixedAmount.amount.toString(), currency: project.fixedAmount.currency },
    hoursPerDay: project.hoursPerDay === null ? null : decimalToString(project.hoursPerDay),
    halfDayMaxHours:
      project.halfDayMaxHours === null ? null : decimalToString(project.halfDayMaxHours),
    roundingKind: project.roundingKind,
    roundingMinutes: project.roundingMinutes,
    roundingDirection: project.roundingDirection,
    roundingScope: project.roundingScope,
    isBillable: project.isBillable,
    color: project.color,
    startsOn: project.startsOn,
    endsOn: project.endsOn,
    archivedAt: project.archivedAt,
  };
}

function definedPatchKeys(value: object): string[] {
  const record = value as Record<string, unknown>;
  return Object.keys(record).filter((key) => record[key] !== undefined);
}

function insertValues(value: New<Project>, ctx: WorkspaceContext): typeof projects.$inferInsert {
  return {
    workspaceId: ctx.workspaceId,
    clientId: value.clientId,
    name: value.name,
    code: value.code,
    description: value.description,
    currency: value.currency,
    billingMode: value.billingMode,
    fixedAmountMinor: value.fixedAmount?.amount ?? null,
    fixedAmountCurrency: value.fixedAmount?.currency ?? null,
    hoursPerDay: value.hoursPerDay === null ? null : decimalToString(value.hoursPerDay),
    halfDayMaxHours: value.halfDayMaxHours === null ? null : decimalToString(value.halfDayMaxHours),
    roundingKind: value.roundingKind,
    roundingMinutes: value.roundingMinutes,
    roundingDirection: value.roundingDirection,
    roundingScope: value.roundingScope,
    isBillable: value.isBillable,
    color: value.color,
    startsOn: value.startsOn,
    endsOn: value.endsOn,
    createdBy: ctx.userId,
    updatedBy: ctx.userId,
  };
}

function patchValues(patch: ProjectPatchInput): Partial<typeof projects.$inferInsert> {
  const values: Partial<typeof projects.$inferInsert> = {};
  if (patch.clientId !== undefined) values.clientId = patch.clientId;
  if (patch.name !== undefined) values.name = patch.name;
  if (patch.code !== undefined) values.code = patch.code;
  if (patch.description !== undefined) values.description = patch.description;
  if (patch.currency !== undefined) values.currency = patch.currency;
  if (patch.billingMode !== undefined) values.billingMode = patch.billingMode;
  if (patch.fixedAmount !== undefined) {
    values.fixedAmountMinor = patch.fixedAmount?.amount ?? null;
    values.fixedAmountCurrency = patch.fixedAmount?.currency ?? null;
  }
  if (patch.hoursPerDay !== undefined) {
    values.hoursPerDay = patch.hoursPerDay === null ? null : decimalToString(patch.hoursPerDay);
  }
  if (patch.halfDayMaxHours !== undefined) {
    values.halfDayMaxHours =
      patch.halfDayMaxHours === null ? null : decimalToString(patch.halfDayMaxHours);
  }
  if (patch.roundingKind !== undefined) values.roundingKind = patch.roundingKind;
  if (patch.roundingMinutes !== undefined) values.roundingMinutes = patch.roundingMinutes;
  if (patch.roundingDirection !== undefined) {
    values.roundingDirection = patch.roundingDirection;
  }
  if (patch.roundingScope !== undefined) values.roundingScope = patch.roundingScope;
  if (patch.isBillable !== undefined) values.isBillable = patch.isBillable;
  if (patch.color !== undefined) values.color = patch.color;
  if (patch.startsOn !== undefined) values.startsOn = patch.startsOn;
  if (patch.endsOn !== undefined) values.endsOn = patch.endsOn;
  return values;
}

/** CRUD, archive/restore and listing for the projects of one workspace. */
export class ProjectsRepository extends WorkspaceRepository {
  async list(options: ProjectListOptions = {}): Promise<Page<Project>> {
    const limit = pageLimit(options.limit);
    const conditions: SQL[] = [eq(projects.workspaceId, this.ctx.workspaceId)];

    if (options.includeArchived !== true) conditions.push(isNull(projects.archivedAt));
    if (options.clientId !== undefined) conditions.push(eq(projects.clientId, options.clientId));

    const query = options.query?.trim();
    if (query !== undefined && query !== "") {
      const pattern = `%${query}%`;
      const search = or(ilike(projects.name, pattern), ilike(projects.code, pattern));
      if (search !== undefined) conditions.push(search);
    }

    if (options.cursor !== undefined) {
      const cursor = decodeCursor(options.cursor);
      conditions.push(
        sql`(lower(${projects.name}), ${projects.id}) > (lower(${cursor.name}), ${cursor.id}::uuid)`,
      );
    }

    const rows = await this.db
      .select()
      .from(projects)
      .where(and(...conditions))
      .orderBy(sql`lower(${projects.name}) asc`, asc(projects.id))
      .limit(limit + 1);

    const hasMore = rows.length > limit;
    const items = hasMore ? rows.slice(0, limit) : rows;
    const last = items.at(-1);

    return {
      items: items.map((row) => toProject(row)),
      nextCursor: hasMore && last !== undefined ? encodeCursor(last) : null,
    };
  }

  async get(id: Id): Promise<Project | null> {
    const [row] = await this.db
      .select()
      .from(projects)
      .where(this.tenantWhere(projects, id))
      .limit(1);
    return row === undefined ? null : toProject(row);
  }

  async create(input: New<Project>): Promise<Project> {
    const value = newProjectSchema.parse(input);
    return guard(() =>
      this.db.transaction(async (tx) => {
        // Archived rows cannot be the target of new references (docs/design/data-model.md §4.2).
        const [client] = await tx
          .select({ archivedAt: clients.archivedAt })
          .from(clients)
          .where(this.tenantWhere(clients, value.clientId))
          .limit(1);
        if (client !== undefined && client.archivedAt !== null) {
          throw new ReferencedRowError({ entity: "client", id: value.clientId });
        }
        const [created] = await tx
          .insert(projects)
          .values(insertValues(value, this.ctx))
          .returning();
        if (created === undefined) throw new Error("projects insert returned no row");
        const project = toProject(created);
        await writeAudit(tx, this.ctx, {
          action: "project.created",
          entityType: "project",
          entityId: project.id,
          diff: { after: auditSnapshot(project) },
        });
        return project;
      }),
    );
  }

  async update(id: Id, patch: Patch<Project>): Promise<Project> {
    const value = projectPatchSchema.parse(patch);
    return guard(() =>
      this.db.transaction(async (tx) => {
        const [existing] = await tx
          .select()
          .from(projects)
          .where(this.tenantWhere(projects, id))
          .for("update")
          .limit(1);
        const before = toProject(this.requireRow(existing, "project", id));
        const [updated] = await tx
          .update(projects)
          .set({ ...patchValues(value), updatedBy: this.ctx.userId })
          .where(this.tenantWhere(projects, id))
          .returning();
        const after = toProject(this.requireRow(updated, "project", id));
        await writeAudit(tx, this.ctx, {
          action: "project.updated",
          entityType: "project",
          entityId: id,
          diff: {
            before: auditSnapshot(before),
            after: auditSnapshot(after),
            changed: definedPatchKeys(value),
          },
        });
        return after;
      }),
    );
  }

  async archive(id: Id): Promise<Project> {
    return guard(() =>
      this.db.transaction(async (tx) => {
        const [existing] = await tx
          .select()
          .from(projects)
          .where(this.tenantWhere(projects, id))
          .for("update")
          .limit(1);
        const before = toProject(this.requireRow(existing, "project", id));
        const [updated] = await tx
          .update(projects)
          .set({
            archivedAt: new Date(),
            archivedBy: this.ctx.userId,
            updatedBy: this.ctx.userId,
          })
          .where(this.tenantWhere(projects, id))
          .returning();
        const after = toProject(this.requireRow(updated, "project", id));
        await writeAudit(tx, this.ctx, {
          action: "project.archived",
          entityType: "project",
          entityId: id,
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

  async restore(id: Id): Promise<Project> {
    return guard(() =>
      this.db.transaction(async (tx) => {
        const [existing] = await tx
          .select()
          .from(projects)
          .where(this.tenantWhere(projects, id))
          .for("update")
          .limit(1);
        const before = toProject(this.requireRow(existing, "project", id));
        const [updated] = await tx
          .update(projects)
          .set({ archivedAt: null, archivedBy: null, updatedBy: this.ctx.userId })
          .where(this.tenantWhere(projects, id))
          .returning();
        const after = toProject(this.requireRow(updated, "project", id));
        await writeAudit(tx, this.ctx, {
          action: "project.restored",
          entityType: "project",
          entityId: id,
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
    await guard(() =>
      this.db.transaction(async (tx) => {
        const [deleted] = await tx
          .delete(projects)
          .where(this.tenantWhere(projects, id))
          .returning();
        const before = toProject(this.requireRow(deleted, "project", id));
        await writeAudit(tx, this.ctx, {
          action: "project.deleted",
          entityType: "project",
          entityId: id,
          diff: { before: auditSnapshot(before) },
        });
      }),
    );
  }
}
