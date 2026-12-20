import { and, desc, eq, gte, lte, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import { auditLog } from "../schema/index.ts";
import { WorkspaceRepository, type Queryable } from "./base.ts";
import type {
  Id,
  IsoInstant,
  JsonObject,
  ListOptions,
  Page,
  UserId,
  WorkspaceContext,
} from "./context.ts";
import { guardQuery } from "./guard.ts";

/** Who acted: a signed-in user, the system itself or an API token (attributed to its user). */
export const auditActorKindSchema = z.enum(["user", "system", "api_token"]);
export type AuditActorKind = z.infer<typeof auditActorKindSchema>;

/** One immutable audit-log entry, as stored in `audit_log`. */
export interface AuditEntry {
  readonly id: bigint;
  readonly workspaceId: Id;
  readonly actorUserId: UserId | null;
  readonly actorKind: AuditActorKind;
  readonly action: string;
  readonly entityType: string;
  readonly entityId: Id;
  readonly diff: JsonObject;
  readonly requestId: string | null;
  readonly createdAt: IsoInstant;
}

export interface AuditEntryInput {
  readonly action: string;
  readonly entityType: string;
  readonly entityId: Id;
  readonly diff: JsonObject;
  readonly actorKind?: AuditActorKind;
  readonly requestId?: string;
}

export interface AuditFilter extends ListOptions {
  readonly entityType?: string;
  readonly entityId?: Id;
  readonly actorUserId?: UserId;
  readonly from?: IsoInstant;
  readonly to?: IsoInstant;
}

const actionSchema = z
  .string()
  .min(3)
  .max(120)
  .regex(/^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/, "Expected a dotted lower-case action name");
const entityTypeSchema = z
  .string()
  .min(1)
  .max(64)
  .regex(/^[a-z][a-z0-9_]*$/, "Expected a lower-case entity type");
const requestIdSchema = z.string().min(1).max(120);
const instantSchema = z.iso.datetime({ offset: true });

function isJsonValue(value: unknown): boolean {
  if (value === null) return true;
  if (typeof value === "string" || typeof value === "boolean") return true;
  if (typeof value === "number") return Number.isFinite(value);
  if (Array.isArray(value)) return value.every(isJsonValue);
  if (typeof value === "object") {
    return Object.values(value).every((nested) => nested !== undefined && isJsonValue(nested));
  }
  return false;
}

const jsonObjectSchema = z.custom<JsonObject>(
  (value) =>
    typeof value === "object" && value !== null && !Array.isArray(value) && isJsonValue(value),
  { error: "Expected a JSON object" },
);

export const auditEntryInputSchema = z.object({
  action: actionSchema,
  entityType: entityTypeSchema,
  entityId: z.uuid(),
  diff: jsonObjectSchema,
  actorKind: auditActorKindSchema.optional(),
  requestId: requestIdSchema.optional(),
});

const auditFilterSchema = z
  .object({
    limit: z.number().int().optional(),
    cursor: z.string().optional(),
    includeArchived: z.boolean().optional(),
    entityType: entityTypeSchema.optional(),
    entityId: z.uuid().optional(),
    actorUserId: z.string().min(1).optional(),
    from: instantSchema.optional(),
    to: instantSchema.optional(),
  })
  .superRefine((value, ctx) => {
    if (
      value.from !== undefined &&
      value.to !== undefined &&
      Date.parse(value.from) > Date.parse(value.to)
    ) {
      ctx.addIssue({ code: "custom", path: ["from"], message: "from must not be after to" });
    }
  });

const cursorSchema = z.object({
  createdAt: instantSchema,
  id: z.string().regex(/^\d+$/, "Expected a positive audit id"),
});

const DEFAULT_PAGE_SIZE = 50;
const MAX_PAGE_SIZE = 200;

type AuditRow = typeof auditLog.$inferSelect;

function pageLimit(limit: number | undefined): number {
  return limit === undefined ? DEFAULT_PAGE_SIZE : Math.min(Math.max(limit, 1), MAX_PAGE_SIZE);
}

function encodeCursor(row: { readonly createdAt: Date; readonly id: bigint }): string {
  return Buffer.from(
    JSON.stringify({ createdAt: row.createdAt.toISOString(), id: row.id.toString() }),
    "utf8",
  ).toString("base64url");
}

function decodeCursor(cursor: string): { readonly createdAt: string; readonly id: string } {
  const parsed: unknown = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8"));
  return cursorSchema.parse(parsed);
}

function toAuditEntry(row: AuditRow): AuditEntry {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    actorUserId: row.actorUserId,
    actorKind: auditActorKindSchema.parse(row.actorKind),
    action: row.action,
    entityType: row.entityType,
    entityId: row.entityId,
    diff: jsonObjectSchema.parse(row.diff),
    requestId: row.requestId,
    createdAt: row.createdAt.toISOString(),
  };
}

/**
 * Append one audit entry. Call it with the transaction handle of the change it describes so the
 * history and the business row commit or roll back together (DATA-009).
 */
export async function writeAudit(
  tx: Queryable,
  ctx: WorkspaceContext,
  entry: AuditEntryInput,
): Promise<void> {
  const value = auditEntryInputSchema.parse(entry);
  const actorKind = value.actorKind ?? "user";
  await guardQuery(() =>
    tx.insert(auditLog).values({
      workspaceId: ctx.workspaceId,
      actorUserId: actorKind === "system" ? null : ctx.userId,
      actorKind,
      action: value.action,
      entityType: value.entityType,
      entityId: value.entityId,
      diff: value.diff,
      requestId: value.requestId ?? null,
    }),
  );
}

/** Read-only, workspace-scoped view of the append-only audit history. */
export class AuditRepository extends WorkspaceRepository {
  async list(filter: AuditFilter = {}): Promise<Page<AuditEntry>> {
    const parsed = auditFilterSchema.parse(filter);
    const limit = pageLimit(parsed.limit);
    const conditions: SQL[] = [eq(auditLog.workspaceId, this.ctx.workspaceId)];

    if (parsed.entityType !== undefined)
      conditions.push(eq(auditLog.entityType, parsed.entityType));
    if (parsed.entityId !== undefined) conditions.push(eq(auditLog.entityId, parsed.entityId));
    if (parsed.actorUserId !== undefined) {
      conditions.push(eq(auditLog.actorUserId, parsed.actorUserId));
    }
    if (parsed.from !== undefined) conditions.push(gte(auditLog.createdAt, new Date(parsed.from)));
    if (parsed.to !== undefined) conditions.push(lte(auditLog.createdAt, new Date(parsed.to)));

    if (parsed.cursor !== undefined) {
      const cursor = decodeCursor(parsed.cursor);
      conditions.push(
        sql`(${auditLog.createdAt}, ${auditLog.id}) < (${cursor.createdAt}::timestamptz, ${cursor.id}::bigint)`,
      );
    }

    const rows = await guardQuery(() =>
      this.db
        .select()
        .from(auditLog)
        .where(and(...conditions))
        .orderBy(desc(auditLog.createdAt), desc(auditLog.id))
        .limit(limit + 1),
    );

    const hasMore = rows.length > limit;
    const items = hasMore ? rows.slice(0, limit) : rows;
    const last = items.at(-1);

    return {
      items: items.map((row) => toAuditEntry(row)),
      nextCursor: hasMore && last !== undefined ? encodeCursor(last) : null,
    };
  }
}
