import { randomUUID } from "node:crypto";
import {
  type BillableEntry,
  type TimeEntry as CoreTimeEntry,
  mergeEntries,
  splitEntry,
} from "@fairhour/core";
import {
  and,
  asc,
  desc,
  eq,
  gt,
  inArray,
  isNotNull,
  isNull,
  lt,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import { z } from "zod";
import { projects } from "../schema/projects.ts";
import { tasks } from "../schema/tasks.ts";
import { timeEntries, timeEntryTags } from "../schema/time-entries.ts";
import { WorkspaceRepository, type Queryable } from "./base.ts";
import type {
  AuditFields,
  Id,
  IsoInstant,
  ListOptions,
  LocalDate,
  New,
  Page,
  Patch,
  SoftDeleteFields,
  UserId,
  WorkspaceContext,
} from "./context.ts";
import { ConflictError, toRepositoryError } from "./errors.ts";

/** Where a time entry was recorded; the database `CHECK` enforces the same set. */
export const timeEntrySourceSchema = z.enum(["web", "desktop", "api", "import"]);
export type TimeEntrySource = z.infer<typeof timeEntrySourceSchema>;

const instantSchema = z.iso.datetime({ offset: true });
const tagIdsSchema = z.array(z.uuid()).max(100);

/** A tracked interval of one workspace member. `endedAt: null` means the timer is running. */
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

const timeEntryObjectSchema = z.object({
  userId: z.string().min(1),
  projectId: z.uuid().nullable(),
  taskId: z.uuid().nullable(),
  description: z.string().max(1000),
  startedAt: instantSchema,
  endedAt: instantSchema.nullable(),
  durationSeconds: z.bigint().nonnegative(),
  billable: z.boolean(),
  source: timeEntrySourceSchema,
});

/** Validation for a manual time entry. `durationSeconds` is accepted for symmetry but recomputed. */
export const newTimeEntrySchema = timeEntryObjectSchema.extend({
  tagIds: tagIdsSchema.optional(),
});

/** Validation for an edit; every field is optional but unknown keys are stripped. */
export const timeEntryPatchSchema = timeEntryObjectSchema.partial().extend({
  tagIds: tagIdsSchema.optional(),
});

const startTimerSchema = z.object({
  startedAt: instantSchema,
  projectId: z.uuid().nullable().optional(),
  taskId: z.uuid().nullable().optional(),
  description: z.string().max(1000).optional(),
  billable: z.boolean().optional(),
  tagIds: tagIdsSchema.optional(),
  source: timeEntrySourceSchema.optional(),
});

const stopTimerSchema = z.object({
  endedAt: instantSchema,
  entryId: z.uuid().optional(),
});

const listBillableSchema = z.object({
  clientId: z.uuid(),
  periodFrom: z.iso.date(),
  periodTo: z.iso.date(),
  timeZone: z.string().min(1),
});

const cursorSchema = z.object({ startedAt: instantSchema, id: z.uuid() });

type TimeEntryRow = typeof timeEntries.$inferSelect;
type NewTimeEntryInput = z.infer<typeof newTimeEntrySchema>;
type TimeEntryPatchInput = z.infer<typeof timeEntryPatchSchema>;
type TimeEntryFields = Omit<TimeEntryPatchInput, "tagIds">;

const DEFAULT_PAGE_SIZE = 50;
const MAX_PAGE_SIZE = 200;

function guard<T>(operation: () => Promise<T>): Promise<T> {
  return operation().catch((error: unknown) => {
    // Drizzle wraps driver failures in a query error; the Postgres error is its cause.
    let current: unknown = error;
    for (let depth = 0; depth < 5; depth += 1) {
      const mapped = toRepositoryError(current);
      if (mapped !== null) throw mapped;
      if (!(current instanceof Error)) break;
      current = current.cause;
    }
    throw error;
  });
}

function pageLimit(limit: number | undefined): number {
  if (limit === undefined || !Number.isFinite(limit)) return DEFAULT_PAGE_SIZE;
  return Math.min(Math.max(Math.trunc(limit), 1), MAX_PAGE_SIZE);
}

function encodeCursor(row: { readonly startedAt: Date; readonly id: string }): string {
  return Buffer.from(
    JSON.stringify({ startedAt: row.startedAt.toISOString(), id: row.id }),
    "utf8",
  ).toString("base64url");
}

function decodeCursor(cursor: string): { readonly startedAt: string; readonly id: string } {
  const parsed: unknown = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8"));
  return cursorSchema.parse(parsed);
}

/** Whole seconds between two instants; a running entry has a stored duration of zero. */
function durationBetween(startedAt: Date, endedAt: Date | null): bigint {
  if (endedAt === null) return 0n;
  return BigInt(Math.max(0, Math.floor((endedAt.getTime() - startedAt.getTime()) / 1000)));
}

function toTimeEntry(row: TimeEntryRow): TimeEntry {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    userId: row.userId,
    projectId: row.projectId,
    taskId: row.taskId,
    description: row.description,
    startedAt: row.startedAt.toISOString(),
    endedAt: row.endedAt === null ? null : row.endedAt.toISOString(),
    durationSeconds: row.durationSeconds,
    billable: row.billable,
    source: row.source as TimeEntrySource,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    createdBy: row.createdBy,
    updatedBy: row.updatedBy,
    deletedAt: row.deletedAt === null ? null : row.deletedAt.toISOString(),
    deletedBy: row.deletedBy,
  };
}

function insertValues(
  value: NewTimeEntryInput,
  ctx: WorkspaceContext,
): typeof timeEntries.$inferInsert {
  const startedAt = new Date(value.startedAt);
  const endedAt = value.endedAt === null ? null : new Date(value.endedAt);
  return {
    workspaceId: ctx.workspaceId,
    userId: value.userId,
    projectId: value.projectId,
    taskId: value.taskId,
    description: value.description,
    startedAt,
    endedAt,
    durationSeconds: durationBetween(startedAt, endedAt),
    billable: value.billable,
    source: value.source,
    createdBy: ctx.userId,
    updatedBy: ctx.userId,
  };
}

function patchValues(
  row: TimeEntryRow,
  patch: TimeEntryFields,
): Partial<typeof timeEntries.$inferInsert> {
  const values: Partial<typeof timeEntries.$inferInsert> = {};
  if (patch.userId !== undefined) values.userId = patch.userId;
  if (patch.projectId !== undefined) values.projectId = patch.projectId;
  if (patch.taskId !== undefined) values.taskId = patch.taskId;
  if (patch.description !== undefined) values.description = patch.description;
  if (patch.billable !== undefined) values.billable = patch.billable;
  if (patch.source !== undefined) values.source = patch.source;

  const timesChanged = patch.startedAt !== undefined || patch.endedAt !== undefined;
  if (timesChanged) {
    const startedAt = patch.startedAt === undefined ? row.startedAt : new Date(patch.startedAt);
    const endedAt =
      patch.endedAt === undefined
        ? row.endedAt
        : patch.endedAt === null
          ? null
          : new Date(patch.endedAt);
    values.startedAt = startedAt;
    values.endedAt = endedAt;
    // `durationSeconds` is derived from the interval, never trusted from the caller.
    values.durationSeconds = durationBetween(startedAt, endedAt);
  }

  return values;
}

function toCoreEntry(row: TimeEntryRow, tags: readonly string[]): CoreTimeEntry {
  if (row.endedAt === null) {
    throw new ConflictError({
      table: "time_entries",
      constraint: "time_entries_running_timer",
    });
  }
  return {
    id: row.id,
    projectId: row.projectId ?? "",
    description: row.description,
    billable: row.billable,
    tags,
    start: row.startedAt.toISOString(),
    end: row.endedAt.toISOString(),
    ...(row.taskId === null ? {} : { taskId: row.taskId }),
  };
}

/**
 * Repository for time entries and the running timer of one workspace.
 *
 * `current`, `start` and `stop` act on the caller across workspaces, because the database keeps at
 * most one running timer per person globally. All other methods stay inside the repository's
 * workspace.
 */
export class TimeEntriesRepository extends WorkspaceRepository {
  async list(options: TimeEntryListOptions = {}): Promise<Page<TimeEntry>> {
    const limit = pageLimit(options.limit);
    const conditions: SQL[] = [
      eq(timeEntries.workspaceId, this.ctx.workspaceId),
      isNull(timeEntries.deletedAt),
    ];

    if (options.userId !== undefined) conditions.push(eq(timeEntries.userId, options.userId));
    if (options.projectId !== undefined) {
      conditions.push(eq(timeEntries.projectId, options.projectId));
    }
    if (options.taskId !== undefined) conditions.push(eq(timeEntries.taskId, options.taskId));
    if (options.billable !== undefined) {
      conditions.push(eq(timeEntries.billable, options.billable));
    }

    if (options.clientId !== undefined) {
      const projectIds = this.db
        .select({ id: projects.id })
        .from(projects)
        .where(
          and(
            eq(projects.workspaceId, this.ctx.workspaceId),
            eq(projects.clientId, options.clientId),
          ),
        );
      conditions.push(inArray(timeEntries.projectId, projectIds));
    }

    if (options.tagIds !== undefined) {
      if (options.tagIds.length === 0) {
        conditions.push(sql`false`);
      } else {
        const entryIds = this.db
          .select({ id: timeEntryTags.timeEntryId })
          .from(timeEntryTags)
          .where(
            and(
              eq(timeEntryTags.workspaceId, this.ctx.workspaceId),
              inArray(timeEntryTags.tagId, [...options.tagIds]),
            ),
          );
        conditions.push(inArray(timeEntries.id, entryIds));
      }
    }

    if (options.from !== undefined) {
      const from = new Date(instantSchema.parse(options.from));
      conditions.push(or(isNull(timeEntries.endedAt), gt(timeEntries.endedAt, from)) ?? sql`false`);
    }
    if (options.to !== undefined) {
      const to = new Date(instantSchema.parse(options.to));
      conditions.push(lt(timeEntries.startedAt, to));
    }

    if (options.cursor !== undefined) {
      const cursor = decodeCursor(options.cursor);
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
    const items = hasMore ? rows.slice(0, limit) : rows;
    const last = items.at(-1);

    return {
      items: items.map((row) => toTimeEntry(row)),
      nextCursor: hasMore && last !== undefined ? encodeCursor(last) : null,
    };
  }

  async get(id: Id): Promise<TimeEntry | null> {
    const [row] = await this.db.select().from(timeEntries).where(this.activeWhere(id)).limit(1);
    return row === undefined ? null : toTimeEntry(row);
  }

  /** The caller's running entry across all workspaces; null when none. */
  async current(): Promise<TimeEntry | null> {
    const row = await this.runningRow(this.db);
    return row === undefined ? null : toTimeEntry(row);
  }

  /** Atomically stops the caller's running entry, if any, and starts this one. */
  async start(input: StartTimerInput): Promise<TimeEntry> {
    const value = startTimerSchema.parse(input);
    const startedAt = new Date(value.startedAt);

    return guard(() =>
      this.db.transaction(async (tx) => {
        await lockUser(tx, this.ctx.userId);

        const running = await this.runningRow(tx);
        if (running !== undefined) {
          await this.finishRunning(tx, running, startedAt);
        }

        const [row] = await tx
          .insert(timeEntries)
          .values({
            workspaceId: this.ctx.workspaceId,
            userId: this.ctx.userId,
            projectId: value.projectId ?? null,
            taskId: value.taskId ?? null,
            description: value.description ?? "",
            startedAt,
            endedAt: null,
            durationSeconds: 0n,
            billable: value.billable ?? true,
            source: value.source ?? "web",
            createdBy: this.ctx.userId,
            updatedBy: this.ctx.userId,
          })
          .returning();
        const created = this.requireRow(row, "time entry", "new");

        if (value.tagIds !== undefined && value.tagIds.length > 0) {
          await this.insertTags(tx, created.id, value.tagIds);
        }
        return toTimeEntry(created);
      }),
    );
  }

  /** Stops the caller's running entry; throws `NotFoundError` when none is running. */
  async stop(input: StopTimerInput): Promise<TimeEntry> {
    const value = stopTimerSchema.parse(input);
    const endedAt = new Date(value.endedAt);

    return guard(() =>
      this.db.transaction(async (tx) => {
        await lockUser(tx, this.ctx.userId);

        const row =
          value.entryId === undefined
            ? await this.runningRow(tx)
            : await this.activeRow(tx, value.entryId);

        if (row?.endedAt !== null) {
          throw new ConflictError({
            table: "time_entries",
            constraint: "time_entries_no_running_timer",
          });
        }

        // Without an explicit id the running entry may belong to another workspace of the same
        // user; the timer is global per user, so that row is stopped too. An explicit id stays
        // tenant-scoped.
        const where =
          value.entryId === undefined
            ? and(
                eq(timeEntries.id, row.id),
                eq(timeEntries.userId, this.ctx.userId),
                isNull(timeEntries.deletedAt),
              )
            : this.activeWhere(row.id);

        const [updated] = await tx
          .update(timeEntries)
          .set({
            endedAt,
            durationSeconds: durationBetween(row.startedAt, endedAt),
            updatedBy: this.ctx.userId,
          })
          .where(where)
          .returning();
        return toTimeEntry(this.requireRow(updated, "time entry", row.id));
      }),
    );
  }

  async create(input: New<TimeEntry> & { readonly tagIds?: readonly Id[] }): Promise<TimeEntry> {
    const { tagIds, ...fields } = newTimeEntrySchema.parse(input);

    return guard(() =>
      this.db.transaction(async (tx) => {
        const [row] = await tx
          .insert(timeEntries)
          .values(insertValues(fields, this.ctx))
          .returning();
        const created = this.requireRow(row, "time entry", "new");

        if (tagIds !== undefined && tagIds.length > 0) {
          await this.insertTags(tx, created.id, tagIds);
        }
        return toTimeEntry(created);
      }),
    );
  }

  async update(
    id: Id,
    patch: Patch<TimeEntry> & { readonly tagIds?: readonly Id[] },
  ): Promise<TimeEntry> {
    const { tagIds, ...fields } = timeEntryPatchSchema.parse(patch);

    return guard(() =>
      this.db.transaction(async (tx) => {
        const row = await this.requireActiveRow(tx, id);
        const [updated] = await tx
          .update(timeEntries)
          .set({ ...patchValues(row, fields), updatedBy: this.ctx.userId })
          .where(this.activeWhere(id))
          .returning();

        if (tagIds !== undefined) {
          await this.replaceTags(tx, id, tagIds);
        }
        return toTimeEntry(this.requireRow(updated, "time entry", id));
      }),
    );
  }

  /** Soft delete; the entry disappears from listings, the timer and billing. */
  async delete(id: Id): Promise<void> {
    await guard(async () => {
      const [row] = await this.db
        .update(timeEntries)
        .set({
          deletedAt: new Date(),
          deletedBy: this.ctx.userId,
          updatedBy: this.ctx.userId,
        })
        .where(this.activeWhere(id))
        .returning({ id: timeEntries.id });
      this.requireRow(row, "time entry", id);
    });
  }

  async restore(id: Id): Promise<TimeEntry> {
    return guard(async () => {
      const [row] = await this.db
        .update(timeEntries)
        .set({ deletedAt: null, deletedBy: null, updatedBy: this.ctx.userId })
        .where(this.tenantWhere(timeEntries, id))
        .returning();
      return toTimeEntry(this.requireRow(row, "time entry", id));
    });
  }

  async split(id: Id, at: IsoInstant): Promise<readonly [TimeEntry, TimeEntry]> {
    const splitAt = instantSchema.parse(at);
    const secondId = randomUUID();

    return guard(() =>
      this.db.transaction(async (tx) => {
        const row = await this.requireActiveRow(tx, id);
        const core = toCoreEntry(row, await this.loadTags(tx, row.id));
        const [first, second] = splitEntry(core, splitAt, secondId);

        const firstEnd = new Date(first.end);
        const secondStart = new Date(second.start);
        const [updated] = await tx
          .update(timeEntries)
          .set({
            endedAt: firstEnd,
            durationSeconds: durationBetween(row.startedAt, firstEnd),
            updatedBy: this.ctx.userId,
          })
          .where(this.activeWhere(id))
          .returning();
        const updatedRow = this.requireRow(updated, "time entry", id);

        const [inserted] = await tx
          .insert(timeEntries)
          .values({
            id: secondId,
            workspaceId: this.ctx.workspaceId,
            userId: row.userId,
            projectId: row.projectId,
            taskId: row.taskId,
            description: second.description,
            startedAt: secondStart,
            endedAt: row.endedAt,
            durationSeconds: durationBetween(secondStart, row.endedAt),
            billable: second.billable,
            source: row.source,
            createdBy: this.ctx.userId,
            updatedBy: this.ctx.userId,
          })
          .returning();
        const insertedRow = this.requireRow(inserted, "time entry", secondId);

        if (second.tags.length > 0) {
          await this.insertTags(tx, secondId, second.tags);
        }
        return [toTimeEntry(updatedRow), toTimeEntry(insertedRow)] as const;
      }),
    );
  }

  async merge(ids: readonly [Id, ...Id[]], patch: Patch<TimeEntry> = {}): Promise<TimeEntry> {
    const uniqueIds = [...new Set(ids)];
    const { tagIds, ...fields } = timeEntryPatchSchema.parse(patch);

    return guard(() =>
      this.db.transaction(async (tx) => {
        const rows: TimeEntryRow[] = [];
        for (const id of uniqueIds) {
          rows.push(await this.requireActiveRow(tx, id));
        }

        const firstRow = rows[0];
        if (firstRow === undefined) {
          throw new ConflictError({
            table: "time_entries",
            constraint: "time_entries_merge_requires_entry",
          });
        }

        let mergedRow = firstRow;
        let mergedCore = toCoreEntry(firstRow, await this.loadTags(tx, firstRow.id));
        for (const next of rows.slice(1)) {
          const nextCore = toCoreEntry(next, await this.loadTags(tx, next.id));
          mergedCore = mergeEntries(mergedCore, nextCore);
          const row = rows.find((candidate) => candidate.id === mergedCore.id);
          if (row === undefined) {
            throw new ConflictError({
              table: "time_entries",
              constraint: "time_entries_merge_unknown_entry",
            });
          }
          mergedRow = row;
        }

        const mergedTimes: TimeEntryRow = {
          ...mergedRow,
          startedAt: new Date(mergedCore.start),
          endedAt: new Date(mergedCore.end),
          description: mergedCore.description,
          billable: mergedCore.billable,
        };
        const mergedStartedAt = new Date(mergedCore.start);
        const mergedEndedAt = new Date(mergedCore.end);
        const [updated] = await tx
          .update(timeEntries)
          .set({
            startedAt: mergedStartedAt,
            endedAt: mergedEndedAt,
            durationSeconds: durationBetween(mergedStartedAt, mergedEndedAt),
            description: mergedCore.description,
            billable: mergedCore.billable,
            ...patchValues(mergedTimes, fields),
            updatedBy: this.ctx.userId,
          })
          .where(this.activeWhere(mergedRow.id))
          .returning();
        const updatedRow = this.requireRow(updated, "time entry", mergedRow.id);

        await this.replaceTags(tx, mergedRow.id, tagIds ?? mergedCore.tags);

        const removed = rows.filter((row) => row.id !== mergedRow.id).map((row) => row.id);
        if (removed.length > 0) {
          await tx
            .update(timeEntries)
            .set({
              deletedAt: new Date(),
              deletedBy: this.ctx.userId,
              updatedBy: this.ctx.userId,
            })
            .where(
              and(
                eq(timeEntries.workspaceId, this.ctx.workspaceId),
                inArray(timeEntries.id, removed),
                isNull(timeEntries.deletedAt),
              ),
            );
        }

        return toTimeEntry(updatedRow);
      }),
    );
  }

  async findOverlaps(input: {
    readonly from: IsoInstant;
    readonly to: IsoInstant;
    readonly excludeId?: Id;
  }): Promise<readonly TimeEntry[]> {
    const from = new Date(instantSchema.parse(input.from));
    const to = new Date(instantSchema.parse(input.to));
    const conditions: SQL[] = [
      eq(timeEntries.workspaceId, this.ctx.workspaceId),
      isNull(timeEntries.deletedAt),
      lt(timeEntries.startedAt, to),
      or(isNull(timeEntries.endedAt), gt(timeEntries.endedAt, from)) ?? sql`false`,
    ];
    if (input.excludeId !== undefined) {
      conditions.push(sql`${timeEntries.id} <> ${input.excludeId}::uuid`);
    }

    const rows = await this.db
      .select()
      .from(timeEntries)
      .where(and(...conditions))
      .orderBy(asc(timeEntries.startedAt), asc(timeEntries.id));
    return rows.map((row) => toTimeEntry(row));
  }

  /** Billable entries for a client/period, ready for `buildInvoiceDraft` (CORE-009). */
  async listBillable(input: {
    readonly clientId: Id;
    readonly periodFrom: LocalDate;
    readonly periodTo: LocalDate;
    readonly timeZone: string;
  }): Promise<readonly BillableEntry[]> {
    const value = listBillableSchema.parse(input);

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
        and(
          eq(tasks.workspaceId, timeEntries.workspaceId),
          eq(tasks.projectId, timeEntries.projectId),
          eq(tasks.id, timeEntries.taskId),
        ),
      )
      .where(
        and(
          eq(timeEntries.workspaceId, this.ctx.workspaceId),
          eq(projects.clientId, value.clientId),
          eq(timeEntries.billable, true),
          isNull(timeEntries.deletedAt),
          isNotNull(timeEntries.projectId),
          isNotNull(timeEntries.endedAt),
          // The period is two local dates in the user's time zone; PostgreSQL resolves the
          // instants, so a DST day stays correct.
          sql`${timeEntries.startedAt} < (${value.periodTo}::date + interval '1 day') AT TIME ZONE ${sql.param(value.timeZone)}`,
          sql`${timeEntries.endedAt} > (${value.periodFrom}::date)::timestamp AT TIME ZONE ${sql.param(value.timeZone)}`,
        ),
      )
      .orderBy(asc(timeEntries.startedAt), asc(timeEntries.id));

    return rows.map(({ entry, taskName }) => {
      if (entry.projectId === null || entry.endedAt === null) {
        throw new ConflictError({
          table: "time_entries",
          constraint: "time_entries_billable_requires_stopped_project",
        });
      }
      return {
        id: entry.id,
        projectId: entry.projectId,
        description: entry.description,
        start: entry.startedAt.toISOString(),
        end: entry.endedAt.toISOString(),
        ...(entry.taskId === null ? {} : { taskId: entry.taskId }),
        ...(taskName === null ? {} : { taskName }),
      };
    });
  }

  private activeWhere(id: Id): SQL {
    return and(this.tenantWhere(timeEntries, id), isNull(timeEntries.deletedAt)) ?? sql`false`;
  }

  private async activeRow(db: Queryable, id: Id): Promise<TimeEntryRow | undefined> {
    const [row] = await db.select().from(timeEntries).where(this.activeWhere(id)).limit(1);
    return row;
  }

  private async requireActiveRow(db: Queryable, id: Id): Promise<TimeEntryRow> {
    return this.requireRow(await this.activeRow(db, id), "time entry", id);
  }

  /** The caller's running entry, regardless of workspace: the timer is global per user. */
  private async runningRow(db: Queryable): Promise<TimeEntryRow | undefined> {
    const [row] = await db
      .select()
      .from(timeEntries)
      .where(
        and(
          eq(timeEntries.userId, this.ctx.userId),
          isNull(timeEntries.endedAt),
          isNull(timeEntries.deletedAt),
        ),
      )
      .orderBy(desc(timeEntries.startedAt))
      .limit(1);
    return row;
  }

  private async finishRunning(
    db: Queryable,
    row: TimeEntryRow,
    requestedEnd: Date,
  ): Promise<TimeEntryRow> {
    // The check constraint requires `ended_at > started_at`; a little clock skew between devices
    // must never make a start fail, so the stop instant is clamped to just after the start.
    const endedAt = new Date(Math.max(requestedEnd.getTime(), row.startedAt.getTime() + 1));
    const [updated] = await db
      .update(timeEntries)
      .set({
        endedAt,
        durationSeconds: durationBetween(row.startedAt, endedAt),
        updatedBy: this.ctx.userId,
      })
      .where(
        and(
          eq(timeEntries.id, row.id),
          eq(timeEntries.userId, this.ctx.userId),
          isNull(timeEntries.endedAt),
        ),
      )
      .returning();
    return this.requireRow(updated, "time entry", row.id);
  }

  private async loadTags(db: Queryable, entryId: Id): Promise<string[]> {
    const rows = await db
      .select({ tagId: timeEntryTags.tagId })
      .from(timeEntryTags)
      .where(
        and(
          eq(timeEntryTags.workspaceId, this.ctx.workspaceId),
          eq(timeEntryTags.timeEntryId, entryId),
        ),
      )
      .orderBy(asc(timeEntryTags.createdAt), asc(timeEntryTags.tagId));
    return rows.map((row) => row.tagId);
  }

  private async insertTags(db: Queryable, entryId: Id, tagIds: readonly Id[]): Promise<void> {
    const unique = [...new Set(tagIds)];
    if (unique.length === 0) return;
    await db.insert(timeEntryTags).values(
      unique.map((tagId) => ({
        workspaceId: this.ctx.workspaceId,
        timeEntryId: entryId,
        tagId,
      })),
    );
  }

  private async replaceTags(db: Queryable, entryId: Id, tagIds: readonly Id[]): Promise<void> {
    await db
      .delete(timeEntryTags)
      .where(
        and(
          eq(timeEntryTags.workspaceId, this.ctx.workspaceId),
          eq(timeEntryTags.timeEntryId, entryId),
        ),
      );
    await this.insertTags(db, entryId, tagIds);
  }
}

/**
 * Serialize starts and stops of one user inside their transactions. The partial unique index is
 * still the final guard; the advisory lock makes the read-then-stop-then-insert sequence safe
 * without failing one of two concurrent starts.
 */
async function lockUser(db: Queryable, userId: UserId): Promise<void> {
  await db.execute(sql`select pg_advisory_xact_lock(hashtextextended(${sql.param(userId)}, 0))`);
}
