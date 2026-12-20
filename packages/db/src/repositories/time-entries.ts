import { randomUUID } from "node:crypto";
import {
  entryDurationSeconds,
  epochSeconds,
  instantFromEpochSeconds,
  localDateOf,
  mergeEntries,
  splitEntry,
  type BillableEntry,
  type TimeEntry as CoreTimeEntry,
} from "@fairhour/core";
import {
  and,
  asc,
  desc,
  eq,
  gt,
  gte,
  inArray,
  isNotNull,
  isNull,
  lt,
  ne,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import { z } from "zod";
import { projects } from "../schema/projects.ts";
import { tags } from "../schema/tags.ts";
import { tasks } from "../schema/tasks.ts";
import { timeEntries, timeEntryTags } from "../schema/time-entries.ts";
import { writeAudit } from "./audit.ts";
import { WorkspaceRepository, type Queryable } from "./base.ts";
import type {
  AuditFields,
  Id,
  IsoInstant,
  JsonObject,
  ListOptions,
  LocalDate,
  New,
  Page,
  Patch,
  SoftDeleteFields,
  UserId,
  WorkspaceContext,
} from "./context.ts";
import {
  ConflictError,
  ConstraintViolationError,
  NotFoundError,
  ReferencedRowError,
} from "./errors.ts";
import { guardQuery } from "./guard.ts";

export const timeEntrySourceSchema = z.enum(["web", "desktop", "api", "import"]);

export type TimeEntrySource = z.infer<typeof timeEntrySourceSchema>;

/** A tracked time entry; a running entry has `endedAt: null` and `durationSeconds: 0`. */
export interface TimeEntry extends AuditFields, SoftDeleteFields {
  readonly id: Id;
  readonly workspaceId: Id;
  readonly userId: UserId;
  readonly projectId: Id | null;
  readonly taskId: Id | null;
  readonly description: string;
  readonly startedAt: IsoInstant;
  readonly endedAt: IsoInstant | null;
  readonly durationSeconds: bigint;
  readonly billable: boolean;
  readonly source: TimeEntrySource;
  readonly tagIds?: readonly Id[];
}

export interface TimeEntryListOptions extends ListOptions {
  readonly from?: IsoInstant;
  readonly to?: IsoInstant;
  readonly userId?: UserId;
  readonly clientId?: Id;
  readonly projectId?: Id;
  readonly taskId?: Id;
  readonly tagIds?: readonly Id[];
  readonly billable?: boolean;
  /** Include soft-deleted entries (hidden by default). */
  readonly includeDeleted?: boolean;
}

export interface StartTimerInput {
  readonly startedAt: IsoInstant;
  readonly projectId?: Id | null;
  readonly taskId?: Id | null;
  readonly description?: string;
  readonly billable?: boolean;
  readonly tagIds?: readonly Id[];
  readonly source?: TimeEntrySource;
}

export interface StopTimerInput {
  readonly endedAt: IsoInstant;
  readonly entryId?: Id;
}

const instantSchema = z.iso.datetime({ offset: true });
const tagIdsSchema = z.array(z.uuid());

const entryFieldsSchema = z
  .object({
    userId: z.string().min(1).optional(),
    projectId: z.uuid().nullable().default(null),
    taskId: z.uuid().nullable().default(null),
    description: z.string().max(1000).default(""),
    startedAt: instantSchema,
    endedAt: instantSchema.nullable().default(null),
    durationSeconds: z.bigint().nonnegative().optional(),
    billable: z.boolean().default(true),
    source: timeEntrySourceSchema.default("web"),
    tagIds: tagIdsSchema.default([]),
  })
  .superRefine((value, ctx) => {
    if (value.taskId !== null && value.projectId === null) {
      ctx.addIssue({
        code: "custom",
        path: ["taskId"],
        message: "A task entry requires a project",
      });
    }
    if (value.endedAt !== null) {
      const started = Date.parse(value.startedAt);
      const ended = Date.parse(value.endedAt);
      if (ended <= started) {
        ctx.addIssue({
          code: "custom",
          path: ["endedAt"],
          message: "An entry must end after it starts",
        });
      }
    }
  });

export const newTimeEntrySchema = entryFieldsSchema;
export const timeEntryPatchSchema = z.object({
  userId: z.string().min(1).optional(),
  projectId: z.uuid().nullable().optional(),
  taskId: z.uuid().nullable().optional(),
  description: z.string().max(1000).optional(),
  startedAt: instantSchema.optional(),
  endedAt: instantSchema.nullable().optional(),
  durationSeconds: z.bigint().nonnegative().optional(),
  billable: z.boolean().optional(),
  source: timeEntrySourceSchema.optional(),
  tagIds: tagIdsSchema.optional(),
});

const startTimerInputSchema = z
  .object({
    startedAt: instantSchema,
    projectId: z.uuid().nullable().default(null),
    taskId: z.uuid().nullable().default(null),
    description: z.string().max(1000).default(""),
    billable: z.boolean().default(true),
    tagIds: tagIdsSchema.default([]),
    source: timeEntrySourceSchema.default("web"),
  })
  .superRefine((value, ctx) => {
    if (value.taskId !== null && value.projectId === null) {
      ctx.addIssue({
        code: "custom",
        path: ["taskId"],
        message: "A task entry requires a project",
      });
    }
  });

const stopTimerInputSchema = z.object({
  endedAt: instantSchema,
  entryId: z.uuid().optional(),
});

const timeEntryListOptionsSchema = z
  .object({
    limit: z.number().optional(),
    cursor: z.string().optional(),
    includeArchived: z.boolean().optional(),
    includeDeleted: z.boolean().optional(),
    from: instantSchema.optional(),
    to: instantSchema.optional(),
    userId: z.string().min(1).optional(),
    clientId: z.uuid().optional(),
    projectId: z.uuid().optional(),
    taskId: z.uuid().optional(),
    tagIds: tagIdsSchema.optional(),
    billable: z.boolean().optional(),
  })
  .superRefine((value, ctx) => {
    if (
      value.from !== undefined &&
      value.to !== undefined &&
      epochSeconds(value.from) > epochSeconds(value.to)
    ) {
      ctx.addIssue({ code: "custom", path: ["from"], message: "from must not be after to" });
    }
  });

const findOverlapsInputSchema = z
  .object({
    from: instantSchema,
    to: instantSchema,
    excludeId: z.uuid().optional(),
  })
  .superRefine((value, ctx) => {
    if (epochSeconds(value.from) > epochSeconds(value.to)) {
      ctx.addIssue({ code: "custom", path: ["from"], message: "from must not be after to" });
    }
  });

const listBillableInputSchema = z
  .object({
    clientId: z.uuid(),
    periodFrom: z.iso.date(),
    periodTo: z.iso.date(),
    timeZone: z.string().min(1),
  })
  .superRefine((value, ctx) => {
    if (value.periodFrom > value.periodTo) {
      ctx.addIssue({
        code: "custom",
        path: ["periodFrom"],
        message: "periodFrom must not be after periodTo",
      });
    }
  });

const mergeIdsSchema = z
  .array(z.uuid())
  .min(1)
  .refine((ids) => new Set(ids).size === ids.length, {
    message: "A merge needs distinct entry ids",
  });

const cursorSchema = z.object({ startedAt: instantSchema, id: z.uuid() });

const DEFAULT_PAGE_SIZE = 50;
const MAX_PAGE_SIZE = 200;
const MAX_START_ATTEMPTS = 5;

type TimeEntryRow = typeof timeEntries.$inferSelect;

interface EntryFields {
  readonly userId: UserId;
  readonly projectId: Id | null;
  readonly taskId: Id | null;
  readonly description: string;
  readonly startedAt: IsoInstant;
  readonly endedAt: IsoInstant | null;
  readonly durationSeconds: bigint;
  readonly billable: boolean;
  readonly source: TimeEntrySource;
  readonly tagIds: readonly Id[];
}

function pageLimit(limit: number | undefined): number {
  if (limit === undefined || !Number.isFinite(limit)) return DEFAULT_PAGE_SIZE;
  return Math.min(Math.max(Math.trunc(limit), 1), MAX_PAGE_SIZE);
}

function normalizeTagIds(tagIds: readonly Id[] | undefined): readonly Id[] {
  if (tagIds === undefined) return [];
  return [...new Set(tagIds)];
}

function encodeCursor(row: { readonly startedAt: Date; readonly id: string }): string {
  return Buffer.from(
    JSON.stringify({ startedAt: row.startedAt.toISOString(), id: row.id }),
    "utf8",
  ).toString("base64url");
}

function decodeCursor(cursor: string): { readonly startedAt: string; readonly id: Id } {
  const parsed: unknown = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8"));
  return cursorSchema.parse(parsed);
}

function toTimeEntry(row: TimeEntryRow, tagIds: readonly Id[]): TimeEntry {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    userId: row.userId,
    projectId: row.projectId,
    taskId: row.taskId,
    description: row.description,
    startedAt: row.startedAt.toISOString(),
    endedAt: row.endedAt?.toISOString() ?? null,
    durationSeconds: row.durationSeconds,
    billable: row.billable,
    source: timeEntrySourceSchema.parse(row.source),
    tagIds,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    createdBy: row.createdBy,
    updatedBy: row.updatedBy,
    deletedAt: row.deletedAt?.toISOString() ?? null,
    deletedBy: row.deletedBy,
  };
}

function fieldsFromParsed(
  parsed: z.infer<typeof entryFieldsSchema>,
  fallbackUserId: UserId,
): EntryFields {
  const endedAt = parsed.endedAt;
  return {
    userId: parsed.userId ?? fallbackUserId,
    projectId: parsed.projectId,
    taskId: parsed.taskId,
    description: parsed.description,
    startedAt: parsed.startedAt,
    endedAt,
    durationSeconds:
      endedAt === null ? 0n : entryDurationSeconds({ start: parsed.startedAt, end: endedAt }),
    billable: parsed.billable,
    source: parsed.source,
    tagIds: normalizeTagIds(parsed.tagIds),
  };
}

function entryColumns(fields: EntryFields) {
  return {
    userId: fields.userId,
    projectId: fields.projectId,
    taskId: fields.taskId,
    description: fields.description,
    startedAt: new Date(fields.startedAt),
    endedAt: fields.endedAt === null ? null : new Date(fields.endedAt),
    durationSeconds: fields.durationSeconds,
    billable: fields.billable,
    source: fields.source,
  };
}

async function loadTagsForEntries(
  db: Queryable,
  workspaceId: Id,
  entryIds: readonly Id[],
): Promise<Map<Id, Id[]>> {
  const byEntry = new Map<Id, Id[]>();
  if (entryIds.length === 0) return byEntry;
  const rows = await db
    .select({ timeEntryId: timeEntryTags.timeEntryId, tagId: timeEntryTags.tagId })
    .from(timeEntryTags)
    .where(
      and(
        eq(timeEntryTags.workspaceId, workspaceId),
        inArray(timeEntryTags.timeEntryId, [...entryIds]),
      ),
    )
    .orderBy(asc(timeEntryTags.createdAt), asc(timeEntryTags.tagId));
  for (const row of rows) {
    const current = byEntry.get(row.timeEntryId);
    if (current === undefined) byEntry.set(row.timeEntryId, [row.tagId]);
    else current.push(row.tagId);
  }
  return byEntry;
}

async function loadTagIds(db: Queryable, workspaceId: Id, entryId: Id): Promise<Id[]> {
  const byEntry = await loadTagsForEntries(db, workspaceId, [entryId]);
  return byEntry.get(entryId) ?? [];
}

async function writeTags(
  db: Queryable,
  workspaceId: Id,
  entryId: Id,
  tagIds: readonly Id[],
): Promise<void> {
  await db
    .delete(timeEntryTags)
    .where(and(eq(timeEntryTags.workspaceId, workspaceId), eq(timeEntryTags.timeEntryId, entryId)));
  if (tagIds.length > 0) {
    await db.insert(timeEntryTags).values(
      tagIds.map((tagId) => ({
        workspaceId,
        timeEntryId: entryId,
        tagId,
      })),
    );
  }
}

async function assertTagsAvailable(
  db: Queryable,
  workspaceId: Id,
  tagIds: readonly Id[],
): Promise<void> {
  if (tagIds.length === 0) return;
  const rows = await db
    .select({ id: tags.id, archivedAt: tags.archivedAt })
    .from(tags)
    .where(and(eq(tags.workspaceId, workspaceId), inArray(tags.id, [...tagIds])));
  const byId = new Map(rows.map((row) => [row.id, row]));
  for (const tagId of tagIds) {
    const row = byId.get(tagId);
    if (row?.archivedAt !== null) {
      throw new ReferencedRowError({ entity: "tag", id: tagId });
    }
  }
}

async function assertReferencesAvailable(
  db: Queryable,
  ctx: WorkspaceContext,
  projectId: Id | null,
  taskId: Id | null,
  options: { readonly checkProject: boolean; readonly checkTask: boolean },
): Promise<void> {
  if (projectId !== null && options.checkProject) {
    const [row] = await db
      .select({ archivedAt: projects.archivedAt })
      .from(projects)
      .where(and(eq(projects.workspaceId, ctx.workspaceId), eq(projects.id, projectId)))
      .limit(1);
    if (row !== undefined && row.archivedAt !== null) {
      throw new ReferencedRowError({ entity: "project", id: projectId });
    }
  }
  if (taskId !== null && options.checkTask) {
    const [row] = await db
      .select({ archivedAt: tasks.archivedAt })
      .from(tasks)
      .where(and(eq(tasks.workspaceId, ctx.workspaceId), eq(tasks.id, taskId)))
      .limit(1);
    if (row !== undefined && row.archivedAt !== null) {
      throw new ReferencedRowError({ entity: "task", id: taskId });
    }
  }
}

function isStartRetryable(error: unknown): boolean {
  return (
    error instanceof ConflictError &&
    (error.retryable || error.constraint === "time_entries_one_running_per_user")
  );
}

function auditSnapshot(entry: TimeEntry): JsonObject {
  return {
    id: entry.id,
    userId: entry.userId,
    projectId: entry.projectId,
    taskId: entry.taskId,
    startedAt: entry.startedAt,
    endedAt: entry.endedAt,
    durationSeconds: entry.durationSeconds.toString(),
    billable: entry.billable,
    source: entry.source,
    tagIds: entry.tagIds ?? [],
    deletedAt: entry.deletedAt,
  };
}

function definedPatchKeys(value: object): string[] {
  const record = value as Record<string, unknown>;
  return Object.keys(record).filter((key) => record[key] !== undefined);
}

function snapshotChanges(before: JsonObject, after: JsonObject): string[] {
  return Object.keys(after).filter(
    (key) => JSON.stringify(before[key] ?? null) !== JSON.stringify(after[key] ?? null),
  );
}

function patchChanges(patch: z.infer<typeof timeEntryPatchSchema>): Record<string, unknown> {
  const changes: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(patch)) {
    if (value !== undefined && key !== "tagIds") changes[key] = value;
  }
  return changes;
}

/** Time entries, the running timer, overlaps and invoice-ready billable entries of a workspace. */
export class TimeEntriesRepository extends WorkspaceRepository {
  async list(options: TimeEntryListOptions = {}): Promise<Page<TimeEntry>> {
    const parsed = timeEntryListOptionsSchema.parse(options);
    const limit = pageLimit(parsed.limit);
    const conditions: SQL[] = [eq(timeEntries.workspaceId, this.ctx.workspaceId)];
    if (parsed.includeDeleted !== true) conditions.push(isNull(timeEntries.deletedAt));
    if (parsed.from !== undefined) {
      conditions.push(gte(timeEntries.startedAt, new Date(parsed.from)));
    }
    if (parsed.to !== undefined) conditions.push(lt(timeEntries.startedAt, new Date(parsed.to)));
    if (parsed.userId !== undefined) conditions.push(eq(timeEntries.userId, parsed.userId));
    if (parsed.projectId !== undefined)
      conditions.push(eq(timeEntries.projectId, parsed.projectId));
    if (parsed.taskId !== undefined) conditions.push(eq(timeEntries.taskId, parsed.taskId));
    if (parsed.billable !== undefined) conditions.push(eq(timeEntries.billable, parsed.billable));
    if (parsed.clientId !== undefined) {
      conditions.push(
        sql`exists (
          select 1 from projects p
          where p.workspace_id = ${this.ctx.workspaceId}
            and p.id = ${timeEntries.projectId}
            and p.client_id = ${parsed.clientId}
        )`,
      );
    }
    const tagIds = normalizeTagIds(parsed.tagIds);
    if (tagIds.length > 0) {
      const placeholders = sql.join(
        tagIds.map((tagId) => sql`${tagId}::uuid`),
        sql`, `,
      );
      conditions.push(
        sql`(
          select count(distinct tet.tag_id)
          from time_entry_tags tet
          where tet.workspace_id = ${this.ctx.workspaceId}
            and tet.time_entry_id = ${timeEntries.id}
            and tet.tag_id in (${placeholders})
        ) = ${tagIds.length}::int`,
      );
    }
    if (parsed.cursor !== undefined) {
      const cursor = decodeCursor(parsed.cursor);
      conditions.push(
        sql`(${timeEntries.startedAt}, ${timeEntries.id}) < (${cursor.startedAt}::timestamptz, ${cursor.id}::uuid)`,
      );
    }

    const rows = await this.db
      .select()
      .from(timeEntries)
      .where(and(...conditions))
      .orderBy(desc(timeEntries.startedAt), desc(timeEntries.id))
      .limit(limit + 1);
    const hasMore = rows.length > limit;
    const selected = hasMore ? rows.slice(0, limit) : rows;
    const last = selected.at(-1);
    const tagsByEntry = await loadTagsForEntries(
      this.db,
      this.ctx.workspaceId,
      selected.map((row) => row.id),
    );
    return {
      items: selected.map((row) => toTimeEntry(row, tagsByEntry.get(row.id) ?? [])),
      nextCursor: hasMore && last !== undefined ? encodeCursor(last) : null,
    };
  }

  async get(id: Id): Promise<TimeEntry | null> {
    const parsedId = z.uuid().parse(id);
    const [row] = await this.db
      .select()
      .from(timeEntries)
      .where(and(this.tenantWhere(timeEntries, parsedId), isNull(timeEntries.deletedAt)))
      .limit(1);
    if (row === undefined) return null;
    const tagIds = await loadTagIds(this.db, this.ctx.workspaceId, parsedId);
    return toTimeEntry(row, tagIds);
  }

  /** The caller's running entry across all workspaces; null when none. */
  async current(): Promise<TimeEntry | null> {
    const [row] = await this.db
      .select()
      .from(timeEntries)
      .where(
        and(
          eq(timeEntries.userId, this.ctx.userId),
          isNull(timeEntries.endedAt),
          isNull(timeEntries.deletedAt),
        ),
      )
      .limit(1);
    if (row === undefined) return null;
    const tagIds = await loadTagIds(this.db, row.workspaceId, row.id);
    return toTimeEntry(row, tagIds);
  }

  /** Atomically stops the caller's running entry, if any, and starts this one. */
  async start(input: StartTimerInput): Promise<TimeEntry> {
    const parsed = startTimerInputSchema.parse(input);
    const fields: EntryFields = {
      userId: this.ctx.userId,
      projectId: parsed.projectId,
      taskId: parsed.taskId,
      description: parsed.description,
      startedAt: parsed.startedAt,
      endedAt: null,
      durationSeconds: 0n,
      billable: parsed.billable,
      source: parsed.source,
      tagIds: normalizeTagIds(parsed.tagIds),
    };

    for (let attempt = 0; ; attempt += 1) {
      try {
        return await guardQuery(() =>
          this.db.transaction(async (tx) => {
            await assertReferencesAvailable(tx, this.ctx, fields.projectId, fields.taskId, {
              checkProject: true,
              checkTask: true,
            });
            await assertTagsAvailable(tx, this.ctx.workspaceId, fields.tagIds);

            const [running] = await tx
              .select()
              .from(timeEntries)
              .where(
                and(
                  eq(timeEntries.userId, this.ctx.userId),
                  isNull(timeEntries.endedAt),
                  isNull(timeEntries.deletedAt),
                ),
              )
              .for("update")
              .limit(1);
            if (running !== undefined) {
              const oldStartSeconds = epochSeconds(running.startedAt.toISOString());
              const requestedSeconds = epochSeconds(fields.startedAt);
              const stopSeconds =
                requestedSeconds > oldStartSeconds ? requestedSeconds : oldStartSeconds + 1n;
              const runningTags = await loadTagIds(tx, running.workspaceId, running.id);
              const [stopped] = await tx
                .update(timeEntries)
                .set({
                  endedAt: new Date(instantFromEpochSeconds(stopSeconds)),
                  durationSeconds: stopSeconds - oldStartSeconds,
                  updatedAt: new Date(),
                  updatedBy: this.ctx.userId,
                })
                .where(
                  and(
                    eq(timeEntries.id, running.id),
                    eq(timeEntries.workspaceId, running.workspaceId),
                    isNull(timeEntries.endedAt),
                    isNull(timeEntries.deletedAt),
                  ),
                )
                .returning();
              if (stopped === undefined) throw new Error("time entry update returned no row");
              const before = toTimeEntry(running, runningTags);
              const after = toTimeEntry(stopped, runningTags);
              await writeAudit(tx, this.ctx, {
                action: "time_entry.stopped",
                entityType: "time_entry",
                entityId: running.id,
                diff: {
                  before: auditSnapshot(before),
                  after: auditSnapshot(after),
                  changed: snapshotChanges(auditSnapshot(before), auditSnapshot(after)),
                },
              });
            }

            const [row] = await tx
              .insert(timeEntries)
              .values({
                ...entryColumns(fields),
                workspaceId: this.ctx.workspaceId,
                createdBy: this.ctx.userId,
                updatedBy: this.ctx.userId,
              })
              .returning();
            if (row === undefined) throw new Error("time entries insert returned no row");
            await writeTags(tx, this.ctx.workspaceId, row.id, fields.tagIds);
            const started = toTimeEntry(row, fields.tagIds);
            await writeAudit(tx, this.ctx, {
              action: "time_entry.started",
              entityType: "time_entry",
              entityId: started.id,
              diff: { after: auditSnapshot(started) },
            });
            return started;
          }),
        );
      } catch (error) {
        if (attempt + 1 < MAX_START_ATTEMPTS && isStartRetryable(error)) continue;
        throw error;
      }
    }
  }

  /** Stops the caller's running entry; throws `NotFoundError` when none is running. */
  async stop(input: StopTimerInput): Promise<TimeEntry> {
    const parsed = stopTimerInputSchema.parse(input);
    return guardQuery(() =>
      this.db.transaction(async (tx) => {
        const conditions: SQL[] = [
          eq(timeEntries.userId, this.ctx.userId),
          isNull(timeEntries.endedAt),
          isNull(timeEntries.deletedAt),
        ];
        if (parsed.entryId !== undefined) {
          conditions.push(eq(timeEntries.id, parsed.entryId));
          conditions.push(eq(timeEntries.workspaceId, this.ctx.workspaceId));
        }
        const [running] = await tx
          .select()
          .from(timeEntries)
          .where(and(...conditions))
          .for("update")
          .limit(1);
        if (running === undefined) {
          throw new NotFoundError("running time entry", parsed.entryId ?? this.ctx.userId);
        }
        const endedAt = new Date(parsed.endedAt);
        if (endedAt.getTime() <= running.startedAt.getTime()) {
          throw new ConstraintViolationError({
            table: "time_entries",
            constraint: "time_entries_ended_after_started",
          });
        }
        const [row] = await tx
          .update(timeEntries)
          .set({
            endedAt,
            durationSeconds: entryDurationSeconds({
              start: running.startedAt.toISOString(),
              end: parsed.endedAt,
            }),
            updatedAt: new Date(),
            updatedBy: this.ctx.userId,
          })
          .where(
            and(
              eq(timeEntries.id, running.id),
              eq(timeEntries.workspaceId, running.workspaceId),
              isNull(timeEntries.endedAt),
              isNull(timeEntries.deletedAt),
            ),
          )
          .returning();
        if (row === undefined) throw new NotFoundError("running time entry", running.id);
        const tagIds = await loadTagIds(tx, row.workspaceId, row.id);
        const before = toTimeEntry(running, tagIds);
        const after = toTimeEntry(row, tagIds);
        await writeAudit(tx, this.ctx, {
          action: "time_entry.stopped",
          entityType: "time_entry",
          entityId: running.id,
          diff: {
            before: auditSnapshot(before),
            after: auditSnapshot(after),
            changed: snapshotChanges(auditSnapshot(before), auditSnapshot(after)),
          },
        });
        return after;
      }),
    );
  }

  async create(input: New<TimeEntry> & { readonly tagIds?: readonly Id[] }): Promise<TimeEntry> {
    const parsed = entryFieldsSchema.parse(input);
    const fields = fieldsFromParsed(parsed, this.ctx.userId);
    return guardQuery(() =>
      this.db.transaction(async (tx) => {
        await assertReferencesAvailable(tx, this.ctx, fields.projectId, fields.taskId, {
          checkProject: true,
          checkTask: true,
        });
        await assertTagsAvailable(tx, this.ctx.workspaceId, fields.tagIds);
        const [row] = await tx
          .insert(timeEntries)
          .values({
            ...entryColumns(fields),
            workspaceId: this.ctx.workspaceId,
            createdBy: this.ctx.userId,
            updatedBy: this.ctx.userId,
          })
          .returning();
        if (row === undefined) throw new Error("time entries insert returned no row");
        await writeTags(tx, this.ctx.workspaceId, row.id, fields.tagIds);
        const created = toTimeEntry(row, fields.tagIds);
        await writeAudit(tx, this.ctx, {
          action: "time_entry.created",
          entityType: "time_entry",
          entityId: created.id,
          diff: { after: auditSnapshot(created) },
        });
        return created;
      }),
    );
  }

  async update(
    id: Id,
    patch: Patch<TimeEntry> & { readonly tagIds?: readonly Id[] },
  ): Promise<TimeEntry> {
    const parsedId = z.uuid().parse(id);
    const parsedPatch = timeEntryPatchSchema.parse(patch);
    const patchTagIds = parsedPatch.tagIds;
    return guardQuery(() =>
      this.db.transaction(async (tx) => {
        const [existing] = await tx
          .select()
          .from(timeEntries)
          .where(and(this.tenantWhere(timeEntries, parsedId), isNull(timeEntries.deletedAt)))
          .for("update")
          .limit(1);
        if (existing === undefined) throw new NotFoundError("time entry", parsedId);
        const existingTags = await loadTagIds(tx, this.ctx.workspaceId, parsedId);
        const parsed = entryFieldsSchema.parse({
          userId: existing.userId,
          projectId: existing.projectId,
          taskId: existing.taskId,
          description: existing.description,
          startedAt: existing.startedAt.toISOString(),
          endedAt: existing.endedAt?.toISOString() ?? null,
          billable: existing.billable,
          source: timeEntrySourceSchema.parse(existing.source),
          tagIds: existingTags,
          ...patchChanges(parsedPatch),
        });
        const fields = fieldsFromParsed(parsed, this.ctx.userId);
        const nextTags = patchTagIds === undefined ? existingTags : normalizeTagIds(patchTagIds);
        await assertReferencesAvailable(tx, this.ctx, fields.projectId, fields.taskId, {
          checkProject: fields.projectId !== existing.projectId,
          checkTask: fields.taskId !== existing.taskId,
        });
        if (patchTagIds !== undefined) {
          await assertTagsAvailable(tx, this.ctx.workspaceId, nextTags);
        }
        const [row] = await tx
          .update(timeEntries)
          .set({
            ...entryColumns(fields),
            updatedAt: new Date(),
            updatedBy: this.ctx.userId,
          })
          .where(and(this.tenantWhere(timeEntries, parsedId), isNull(timeEntries.deletedAt)))
          .returning();
        if (row === undefined) throw new NotFoundError("time entry", parsedId);
        if (patchTagIds !== undefined) {
          await writeTags(tx, this.ctx.workspaceId, parsedId, nextTags);
        }
        const before = toTimeEntry(existing, existingTags);
        const after = toTimeEntry(row, nextTags);
        await writeAudit(tx, this.ctx, {
          action: "time_entry.updated",
          entityType: "time_entry",
          entityId: parsedId,
          diff: {
            before: auditSnapshot(before),
            after: auditSnapshot(after),
            changed: definedPatchKeys(parsedPatch),
          },
        });
        return after;
      }),
    );
  }

  /** Soft delete (`deleted_at`); hidden from listings, timer and billing. */
  async delete(id: Id): Promise<void> {
    const parsedId = z.uuid().parse(id);
    await guardQuery(() =>
      this.db.transaction(async (tx) => {
        const [existing] = await tx
          .select()
          .from(timeEntries)
          .where(and(this.tenantWhere(timeEntries, parsedId), isNull(timeEntries.deletedAt)))
          .for("update")
          .limit(1);
        const beforeRow = this.requireRow(existing, "time entry", parsedId);
        const tagIds = await loadTagIds(tx, this.ctx.workspaceId, parsedId);
        const [row] = await tx
          .update(timeEntries)
          .set({
            deletedAt: new Date(),
            deletedBy: this.ctx.userId,
            updatedAt: new Date(),
            updatedBy: this.ctx.userId,
          })
          .where(and(this.tenantWhere(timeEntries, parsedId), isNull(timeEntries.deletedAt)))
          .returning();
        if (row === undefined) throw new NotFoundError("time entry", parsedId);
        const before = toTimeEntry(beforeRow, tagIds);
        const after = toTimeEntry(row, tagIds);
        await writeAudit(tx, this.ctx, {
          action: "time_entry.deleted",
          entityType: "time_entry",
          entityId: parsedId,
          diff: {
            before: auditSnapshot(before),
            after: auditSnapshot(after),
            changed: ["deletedAt"],
          },
        });
      }),
    );
  }

  async restore(id: Id): Promise<TimeEntry> {
    const parsedId = z.uuid().parse(id);
    return guardQuery(() =>
      this.db.transaction(async (tx) => {
        const [existing] = await tx
          .select()
          .from(timeEntries)
          .where(this.tenantWhere(timeEntries, parsedId))
          .for("update")
          .limit(1);
        const beforeRow = this.requireRow(existing, "time entry", parsedId);
        const tagIds = await loadTagIds(tx, this.ctx.workspaceId, parsedId);
        const [row] = await tx
          .update(timeEntries)
          .set({
            deletedAt: null,
            deletedBy: null,
            updatedAt: new Date(),
            updatedBy: this.ctx.userId,
          })
          .where(this.tenantWhere(timeEntries, parsedId))
          .returning();
        const restored = this.requireRow(row, "time entry", parsedId);
        const before = toTimeEntry(beforeRow, tagIds);
        const after = toTimeEntry(restored, tagIds);
        await writeAudit(tx, this.ctx, {
          action: "time_entry.restored",
          entityType: "time_entry",
          entityId: parsedId,
          diff: {
            before: auditSnapshot(before),
            after: auditSnapshot(after),
            changed: ["deletedAt"],
          },
        });
        return after;
      }),
    );
  }

  async split(id: Id, at: IsoInstant): Promise<readonly [TimeEntry, TimeEntry]> {
    const parsedId = z.uuid().parse(id);
    const parsedAt = instantSchema.parse(at);
    return guardQuery(() =>
      this.db.transaction(async (tx) => {
        const [row] = await tx
          .select()
          .from(timeEntries)
          .where(and(this.tenantWhere(timeEntries, parsedId), isNull(timeEntries.deletedAt)))
          .for("update")
          .limit(1);
        const entry = this.requireRow(row, "time entry", parsedId);
        if (entry.endedAt === null) {
          throw new ConstraintViolationError({
            table: "time_entries",
            constraint: "time_entries_ended_after_started",
          });
        }
        const tagIds = await loadTagIds(tx, this.ctx.workspaceId, parsedId);
        const newId = randomUUID();
        const source = timeEntrySourceSchema.parse(entry.source);
        const coreEntry: CoreTimeEntry = {
          id: entry.id,
          projectId: entry.projectId ?? "",
          ...(entry.taskId === null ? {} : { taskId: entry.taskId }),
          description: entry.description,
          billable: entry.billable,
          tags: tagIds,
          start: entry.startedAt.toISOString(),
          end: entry.endedAt.toISOString(),
        };
        const [first, second] = splitEntry(coreEntry, parsedAt, newId);
        const [updatedFirst] = await tx
          .update(timeEntries)
          .set({
            endedAt: new Date(first.end),
            durationSeconds: entryDurationSeconds({ start: first.start, end: first.end }),
            updatedAt: new Date(),
            updatedBy: this.ctx.userId,
          })
          .where(and(this.tenantWhere(timeEntries, parsedId), isNull(timeEntries.deletedAt)))
          .returning();
        if (updatedFirst === undefined) throw new NotFoundError("time entry", parsedId);
        const [insertedSecond] = await tx
          .insert(timeEntries)
          .values({
            id: second.id,
            workspaceId: this.ctx.workspaceId,
            userId: entry.userId,
            projectId: entry.projectId,
            taskId: entry.taskId,
            description: second.description,
            startedAt: new Date(second.start),
            endedAt: new Date(second.end),
            durationSeconds: entryDurationSeconds({ start: second.start, end: second.end }),
            billable: second.billable,
            source,
            createdBy: this.ctx.userId,
            updatedBy: this.ctx.userId,
          })
          .returning();
        if (insertedSecond === undefined) {
          throw new Error("time entry insert returned no row");
        }
        await writeTags(tx, this.ctx.workspaceId, second.id, second.tags);
        const before = toTimeEntry(entry, tagIds);
        const firstEntry = toTimeEntry(updatedFirst, tagIds);
        const secondEntry = toTimeEntry(insertedSecond, second.tags);
        await writeAudit(tx, this.ctx, {
          action: "time_entry.split",
          entityType: "time_entry",
          entityId: parsedId,
          diff: {
            before: auditSnapshot(before),
            after: auditSnapshot(firstEntry),
            changed: snapshotChanges(auditSnapshot(before), auditSnapshot(firstEntry)),
          },
        });
        await writeAudit(tx, this.ctx, {
          action: "time_entry.created",
          entityType: "time_entry",
          entityId: secondEntry.id,
          diff: { after: auditSnapshot(secondEntry) },
        });
        return [firstEntry, secondEntry] as const;
      }),
    );
  }

  async merge(
    ids: readonly [Id, ...Id[]],
    patch: Patch<TimeEntry> & { readonly tagIds?: readonly Id[] } = {},
  ): Promise<TimeEntry> {
    const parsedIds = mergeIdsSchema.parse(ids);
    const parsedPatch = timeEntryPatchSchema.parse(patch);
    return guardQuery(() =>
      this.db.transaction(async (tx) => {
        const rows = await tx
          .select()
          .from(timeEntries)
          .where(
            and(
              eq(timeEntries.workspaceId, this.ctx.workspaceId),
              isNull(timeEntries.deletedAt),
              inArray(timeEntries.id, [...parsedIds]),
            ),
          )
          .for("update");
        const byId = new Map(rows.map((row) => [row.id, row]));
        const orderedRows: TimeEntryRow[] = [];
        for (const entryId of parsedIds) {
          const row = byId.get(entryId);
          if (row === undefined) throw new NotFoundError("time entry", entryId);
          orderedRows.push(row);
        }
        const ordered = orderedRows
          .map((row, index) => ({
            row,
            index,
            startSeconds: epochSeconds(row.startedAt.toISOString()),
          }))
          .sort((a, b) =>
            a.startSeconds < b.startSeconds
              ? -1
              : a.startSeconds > b.startSeconds
                ? 1
                : a.index - b.index,
          );
        const tagsByEntry = await loadTagsForEntries(tx, this.ctx.workspaceId, parsedIds);
        const coreEntries: CoreTimeEntry[] = [];
        for (const { row } of ordered) {
          if (row.endedAt === null) {
            throw new ConstraintViolationError({
              table: "time_entries",
              constraint: "time_entries_ended_after_started",
            });
          }
          coreEntries.push({
            id: row.id,
            projectId: row.projectId ?? "",
            ...(row.taskId === null ? {} : { taskId: row.taskId }),
            description: row.description,
            billable: row.billable,
            tags: tagsByEntry.get(row.id) ?? [],
            start: row.startedAt.toISOString(),
            end: row.endedAt.toISOString(),
          });
        }
        const merged = coreEntries.reduce((acc, entry) => mergeEntries(acc, entry));
        const keptRow = byId.get(merged.id);
        if (keptRow === undefined) throw new NotFoundError("time entry", merged.id);
        const parsed = entryFieldsSchema.parse({
          userId: keptRow.userId,
          projectId: merged.projectId === "" ? null : merged.projectId,
          taskId: merged.taskId ?? null,
          description: merged.description,
          startedAt: merged.start,
          endedAt: merged.end,
          billable: merged.billable,
          source: timeEntrySourceSchema.parse(keptRow.source),
          tagIds: merged.tags,
          ...patchChanges(parsedPatch),
        });
        const fields = fieldsFromParsed(parsed, this.ctx.userId);
        const finalTags =
          parsedPatch.tagIds === undefined
            ? normalizeTagIds(merged.tags)
            : normalizeTagIds(parsedPatch.tagIds);
        await assertReferencesAvailable(tx, this.ctx, fields.projectId, fields.taskId, {
          checkProject: fields.projectId !== keptRow.projectId,
          checkTask: fields.taskId !== keptRow.taskId,
        });
        if (parsedPatch.tagIds !== undefined) {
          await assertTagsAvailable(tx, this.ctx.workspaceId, finalTags);
        }
        const [updated] = await tx
          .update(timeEntries)
          .set({
            ...entryColumns(fields),
            updatedAt: new Date(),
            updatedBy: this.ctx.userId,
          })
          .where(and(this.tenantWhere(timeEntries, merged.id), isNull(timeEntries.deletedAt)))
          .returning();
        if (updated === undefined) throw new NotFoundError("time entry", merged.id);
        const otherIds = parsedIds.filter((entryId) => entryId !== merged.id);
        const mergedAt = new Date();
        if (otherIds.length > 0) {
          await tx
            .update(timeEntries)
            .set({
              deletedAt: mergedAt,
              deletedBy: this.ctx.userId,
              updatedAt: mergedAt,
              updatedBy: this.ctx.userId,
            })
            .where(
              and(
                eq(timeEntries.workspaceId, this.ctx.workspaceId),
                inArray(timeEntries.id, otherIds),
                isNull(timeEntries.deletedAt),
              ),
            );
        }
        await writeTags(tx, this.ctx.workspaceId, merged.id, finalTags);
        const keptTags = tagsByEntry.get(merged.id) ?? [];
        const before = toTimeEntry(keptRow, keptTags);
        const after = toTimeEntry(updated, finalTags);
        await writeAudit(tx, this.ctx, {
          action: "time_entry.merged",
          entityType: "time_entry",
          entityId: merged.id,
          diff: {
            before: auditSnapshot(before),
            after: auditSnapshot(after),
            changed: [
              ...new Set([
                ...snapshotChanges(auditSnapshot(before), auditSnapshot(after)),
                ...definedPatchKeys(parsedPatch),
              ]),
            ],
          },
        });
        for (const otherId of otherIds) {
          const otherRow = byId.get(otherId);
          if (otherRow === undefined) throw new NotFoundError("time entry", otherId);
          const otherBefore = toTimeEntry(otherRow, tagsByEntry.get(otherId) ?? []);
          const otherAfter: TimeEntry = {
            ...otherBefore,
            deletedAt: mergedAt.toISOString(),
            deletedBy: this.ctx.userId,
          };
          await writeAudit(tx, this.ctx, {
            action: "time_entry.merged",
            entityType: "time_entry",
            entityId: otherId,
            diff: {
              before: auditSnapshot(otherBefore),
              after: auditSnapshot(otherAfter),
              changed: ["deletedAt"],
            },
          });
        }
        return after;
      }),
    );
  }

  async findOverlaps(input: {
    readonly from: IsoInstant;
    readonly to: IsoInstant;
    readonly excludeId?: Id;
  }): Promise<readonly TimeEntry[]> {
    const parsed = findOverlapsInputSchema.parse(input);
    const conditions: SQL[] = [
      eq(timeEntries.workspaceId, this.ctx.workspaceId),
      isNull(timeEntries.deletedAt),
      lt(timeEntries.startedAt, new Date(parsed.to)),
    ];
    const overlaps = or(
      isNull(timeEntries.endedAt),
      gt(timeEntries.endedAt, new Date(parsed.from)),
    );
    if (overlaps !== undefined) conditions.push(overlaps);
    if (parsed.excludeId !== undefined) {
      conditions.push(ne(timeEntries.id, parsed.excludeId));
    }
    const rows = await this.db
      .select()
      .from(timeEntries)
      .where(and(...conditions))
      .orderBy(asc(timeEntries.startedAt), asc(timeEntries.id));
    const tagsByEntry = await loadTagsForEntries(
      this.db,
      this.ctx.workspaceId,
      rows.map((row) => row.id),
    );
    return rows.map((row) => toTimeEntry(row, tagsByEntry.get(row.id) ?? []));
  }

  /** Billable entries for a client/period, ready for `buildInvoiceDraft` (CORE-009). */
  async listBillable(input: {
    readonly clientId: Id;
    readonly periodFrom: LocalDate;
    readonly periodTo: LocalDate;
    readonly timeZone: string;
  }): Promise<readonly BillableEntry[]> {
    const parsed = listBillableInputSchema.parse(input);
    localDateOf("1970-01-01T00:00:00Z", parsed.timeZone);
    const rows = await this.db
      .select({ entry: timeEntries, taskName: tasks.name })
      .from(timeEntries)
      .innerJoin(
        projects,
        and(
          eq(projects.workspaceId, timeEntries.workspaceId),
          eq(projects.id, timeEntries.projectId),
        ),
      )
      .leftJoin(
        tasks,
        and(eq(tasks.workspaceId, timeEntries.workspaceId), eq(tasks.id, timeEntries.taskId)),
      )
      .where(
        and(
          eq(timeEntries.workspaceId, this.ctx.workspaceId),
          eq(projects.clientId, parsed.clientId),
          eq(timeEntries.billable, true),
          isNotNull(timeEntries.endedAt),
          isNull(timeEntries.deletedAt),
          isNull(projects.archivedAt),
        ),
      )
      .orderBy(asc(timeEntries.startedAt), asc(timeEntries.id));
    const billable: BillableEntry[] = [];
    for (const row of rows) {
      const entry = row.entry;
      if (entry.endedAt === null || entry.projectId === null) continue;
      const start = entry.startedAt.toISOString();
      const date = localDateOf(start, parsed.timeZone);
      if (date < parsed.periodFrom || date > parsed.periodTo) continue;
      billable.push({
        id: entry.id,
        projectId: entry.projectId,
        description: entry.description,
        start,
        end: entry.endedAt.toISOString(),
        ...(entry.taskId === null ? {} : { taskId: entry.taskId }),
        ...(row.taskName === null ? {} : { taskName: row.taskName }),
      });
    }
    return billable;
  }
}
