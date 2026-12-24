import {
  epochSeconds,
  findOverlaps,
  instantFromEpochSeconds,
  splitByLocalDay,
  type OverlapPair,
} from "@fairhour/core";
import {
  TimeEntriesRepository,
  UserProfiles,
  timeEntrySourceSchema,
  type TimeEntry,
  type WorkspaceScope,
} from "@fairhour/db";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { can, permittedProcedure } from "../permissions";
import { router } from "../trpc";
import {
  auditDtoFields,
  compact,
  idInput,
  listInputFields,
  pageOutput,
  workspaceScope,
} from "./shared";

const instantSchema = z.iso.datetime({ offset: true });
const integerString = z.string().regex(/^\d+$/, "Expected a whole number");

const nullableText = z.string().max(1000);

/** A warning emitted when a saved entry overlaps another entry in the workspace. */
export const overlapWarningOutput = z.object({
  code: z.literal("overlap"),
  firstEntryId: z.uuid(),
  secondEntryId: z.uuid(),
  overlapSeconds: integerString,
});

/** One overlap warning as the API returns it. */
export type OverlapWarning = z.infer<typeof overlapWarningOutput>;

const entryCreateFields = {
  projectId: z.uuid().nullable().default(null),
  taskId: z.uuid().nullable().default(null),
  description: nullableText.default(""),
  startedAt: instantSchema,
  endedAt: instantSchema.nullable().default(null),
  billable: z.boolean().default(true),
  source: timeEntrySourceSchema.default("web"),
  tagIds: z.array(z.uuid()).default([]),
};

/** Input of `entries.list`: a local date range resolved in the user's time zone. */
export const entryListInput = z
  .object({
    ...listInputFields,
    direction: z.enum(["forward", "backward"]).optional(),
    includeDeleted: z.boolean().optional(),
    from: z.iso.date(),
    to: z.iso.date(),
    userId: z.string().min(1).optional(),
    clientId: z.uuid().optional(),
    projectId: z.uuid().optional(),
    taskId: z.uuid().optional(),
    tagIds: z.array(z.uuid()).optional(),
    billable: z.boolean().optional(),
  })
  .strict()
  .superRefine((value, ctx) => {
    if (value.from > value.to) {
      ctx.addIssue({
        code: "custom",
        path: ["from"],
        message: "from must not be after to",
      });
    }
  });

/** Input of `entries.create`; defaults follow the repository schema. */
export const entryCreateInput = z
  .object(entryCreateFields)
  .strict()
  .superRefine((value, ctx) => {
    if (value.taskId !== null && value.projectId === null) {
      ctx.addIssue({
        code: "custom",
        path: ["taskId"],
        message: "A task entry requires a project",
      });
    }
    if (value.endedAt !== null && epochSeconds(value.endedAt) <= epochSeconds(value.startedAt)) {
      ctx.addIssue({
        code: "custom",
        path: ["endedAt"],
        message: "An entry must end after it starts",
      });
    }
  });

const entryPatchFields = {
  projectId: z.uuid().nullable(),
  taskId: z.uuid().nullable(),
  description: nullableText,
  startedAt: instantSchema,
  endedAt: instantSchema.nullable(),
  billable: z.boolean(),
  source: timeEntrySourceSchema,
  tagIds: z.array(z.uuid()),
};

const entryPatchSchema = z.object(entryPatchFields).strict().partial();

/** Input of `entries.update`: the row id plus the fields to change. */
export const entryUpdateInput = z.object({ id: z.uuid() }).extend(entryPatchSchema.shape).strict();

/** Input of `entries.split`: the row id and the instant at which to split it. */
export const entrySplitInput = z.object({ id: z.uuid(), at: instantSchema }).strict();

const entryIdsSchema = z
  .array(z.uuid())
  .min(1)
  .max(200)
  .refine((ids) => new Set(ids).size === ids.length, {
    message: "Expected distinct entry ids",
  });

/** Input of `entries.merge`: the entry ids plus optional metadata overrides. */
export const entryMergeInput = z
  .object({ ids: entryIdsSchema })
  .extend(entryPatchSchema.shape)
  .strict();

/** Input of `entries.bulkUpdate`: the entry ids plus the fields to set on all of them. */
export const entryBulkUpdateInput = z
  .object({ ids: entryIdsSchema })
  .extend(entryPatchSchema.shape)
  .strict();

/** A time entry as the API returns it: `durationSeconds` is an exact string, never a `bigint`. */
export const entryOutput = z.object({
  id: z.uuid(),
  workspaceId: z.uuid(),
  userId: z.string().min(1),
  projectId: z.uuid().nullable(),
  taskId: z.uuid().nullable(),
  description: z.string(),
  startedAt: z.iso.datetime(),
  endedAt: z.iso.datetime().nullable(),
  durationSeconds: integerString,
  billable: z.boolean(),
  source: timeEntrySourceSchema,
  tagIds: z.array(z.uuid()),
  ...auditDtoFields,
  deletedAt: z.iso.datetime().nullable(),
  deletedBy: z.string().nullable(),
});

/** A single entry returned by a mutation together with any overlap warnings. */
export const entryMutationOutput = z.object({
  entry: entryOutput,
  warnings: z.array(overlapWarningOutput),
});

/** A page of entries plus overlap warnings among the returned entries. */
export const entryListOutput = pageOutput(entryOutput).extend({
  warnings: z.array(overlapWarningOutput),
});

/** Input of `entries.get`: the entry id. */
export const entryGetInput = idInput;

export function toEntryDto(row: TimeEntry): z.infer<typeof entryOutput> {
  return entryOutput.parse({
    id: row.id,
    workspaceId: row.workspaceId,
    userId: row.userId,
    projectId: row.projectId,
    taskId: row.taskId,
    description: row.description,
    startedAt: row.startedAt,
    endedAt: row.endedAt,
    durationSeconds: row.durationSeconds.toString(),
    billable: row.billable,
    source: row.source,
    tagIds: [...(row.tagIds ?? [])],
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    createdBy: row.createdBy,
    updatedBy: row.updatedBy,
    deletedAt: row.deletedAt,
    deletedBy: row.deletedBy,
  });
}

interface OverlapCandidate {
  readonly id: string;
  readonly start: string;
  readonly end: string | null;
}

function toOverlapWarning(pair: OverlapPair<OverlapCandidate>): OverlapWarning {
  return overlapWarningOutput.parse({
    code: "overlap",
    firstEntryId: pair.first.id,
    secondEntryId: pair.second.id,
    overlapSeconds: pair.overlapSeconds.toString(),
  });
}

/**
 * Overlap warnings among `entries`, measured at `now` for running entries. When `onlyIds` is
 * given, pairs that involve none of those entries are ignored.
 */
export function overlapWarningsFor(
  entries: readonly TimeEntry[],
  now: string,
  onlyIds?: ReadonlySet<string>,
): OverlapWarning[] {
  if (entries.length === 0) return [];
  const candidates: OverlapCandidate[] = entries.map((entry) => ({
    id: entry.id,
    start: entry.startedAt,
    end: entry.endedAt,
  }));
  return findOverlaps(candidates, { now })
    .filter(
      ({ first, second }) =>
        onlyIds === undefined || onlyIds.has(first.id) || onlyIds.has(second.id),
    )
    .map((pair) => toOverlapWarning(pair));
}

/** Load the entries overlapping a mutation and return the warnings that involve it. */
export async function entryOverlapWarnings(
  scope: WorkspaceScope,
  entries: readonly TimeEntry[],
  now: string,
): Promise<OverlapWarning[]> {
  if (entries.length === 0) return [];
  const repository = scope.repository(TimeEntriesRepository);
  const candidates = new Map<string, TimeEntry>();
  const mutatedIds = new Set<string>();
  for (const entry of entries) {
    candidates.set(entry.id, entry);
    mutatedIds.add(entry.id);
  }
  for (const entry of entries) {
    const end =
      entry.endedAt ?? (epochSeconds(now) > epochSeconds(entry.startedAt) ? now : entry.startedAt);
    const overlapping = await repository.findOverlaps({
      from: entry.startedAt,
      to: end,
      excludeId: entry.id,
    });
    for (const item of overlapping) {
      if (!candidates.has(item.id)) candidates.set(item.id, item);
    }
  }
  return overlapWarningsFor([...candidates.values()], now, mutatedIds);
}

function localDayBounds(
  date: string,
  timeZone: string,
): { readonly start: string; readonly end: string } {
  const noonSeconds = epochSeconds(`${date}T12:00:00Z`);
  const parts = splitByLocalDay(
    {
      start: instantFromEpochSeconds(noonSeconds - 172_800n),
      end: instantFromEpochSeconds(noonSeconds + 172_800n),
    },
    timeZone,
  );
  const part = parts.find((item) => item.date === date);
  if (part === undefined) {
    throw new TRPCError({ code: "BAD_REQUEST", message: `Invalid date: ${date}` });
  }
  return { start: part.start, end: part.end };
}

/** Turn an inclusive local date range into half-open UTC instants, DST-safe. */
function localDateRange(
  from: string,
  to: string,
  timeZone: string,
): { readonly from: string; readonly to: string } {
  const start = localDayBounds(from, timeZone).start;
  const end = localDayBounds(to, timeZone).end;
  return { from: start, to: end };
}

function notFound(id: string): TRPCError {
  return new TRPCError({
    code: "NOT_FOUND",
    message: `Time entry ${id} was not found in this workspace`,
  });
}

function assertCanManage(ctx: Parameters<typeof workspaceScope>[0], entry: TimeEntry): void {
  if (ctx.session === null || ctx.workspace === null) {
    throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Internal server error" });
  }
  if (entry.userId !== ctx.session.userId && !can(ctx.workspace.role, "time:manage-others")) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "You can only manage your own time entries",
    });
  }
}

async function requireOwnedEntries(
  ctx: Parameters<typeof workspaceScope>[0],
  scope: WorkspaceScope,
  ids: readonly string[],
): Promise<void> {
  const repository = scope.repository(TimeEntriesRepository);
  for (const id of ids) {
    const entry = await repository.get(id);
    if (entry === null) throw notFound(id);
    assertCanManage(ctx, entry);
  }
}

/** Time entries and their bulk operations for the selected workspace. */
export const entriesRouter = router({
  list: permittedProcedure("workspace:read")
    .input(entryListInput)
    .output(entryListOutput)
    .query(async ({ ctx, input }) => {
      const scope = workspaceScope(ctx);
      const profile = await new UserProfiles(ctx.db).get(ctx.session.userId);
      const { from, to, includeDeleted, direction: _direction, ...options } = input;
      const range = localDateRange(from, to, profile.timeZone);
      const page = await scope
        .repository(TimeEntriesRepository)
        .list(compact({ ...options, includeDeleted, ...range }));
      const now = new Date().toISOString();
      return {
        items: page.items.map((row) => toEntryDto(row)),
        nextCursor: page.nextCursor,
        warnings: overlapWarningsFor(page.items, now),
      };
    }),

  get: permittedProcedure("workspace:read")
    .input(entryGetInput)
    .output(entryOutput)
    .query(async ({ ctx, input }) => {
      const entry = await workspaceScope(ctx).repository(TimeEntriesRepository).get(input.id);
      if (entry === null) throw notFound(input.id);
      return toEntryDto(entry);
    }),

  create: permittedProcedure("time:track")
    .input(entryCreateInput)
    .output(entryMutationOutput)
    .mutation(async ({ ctx, input }) => {
      const scope = workspaceScope(ctx);
      const entry = await scope.repository(TimeEntriesRepository).create({
        ...input,
        userId: ctx.session.userId,
        durationSeconds: 0n,
      });
      const warnings = await entryOverlapWarnings(scope, [entry], new Date().toISOString());
      return { entry: toEntryDto(entry), warnings };
    }),

  update: permittedProcedure("time:track")
    .input(entryUpdateInput)
    .output(entryMutationOutput)
    .mutation(async ({ ctx, input }) => {
      const scope = workspaceScope(ctx);
      const repository = scope.repository(TimeEntriesRepository);
      const existing = await repository.get(input.id);
      if (existing === null) throw notFound(input.id);
      assertCanManage(ctx, existing);
      const { id, ...patch } = input;
      const entry = await repository.update(id, compact(patch));
      const warnings = await entryOverlapWarnings(scope, [entry], new Date().toISOString());
      return { entry: toEntryDto(entry), warnings };
    }),

  delete: permittedProcedure("time:track")
    .input(entryGetInput)
    .mutation(async ({ ctx, input }) => {
      const scope = workspaceScope(ctx);
      const repository = scope.repository(TimeEntriesRepository);
      const existing = await repository.get(input.id);
      if (existing === null) throw notFound(input.id);
      assertCanManage(ctx, existing);
      await repository.delete(input.id);
    }),

  split: permittedProcedure("time:track")
    .input(entrySplitInput)
    .output(
      z.object({
        entries: z.tuple([entryOutput, entryOutput]),
        warnings: z.array(overlapWarningOutput),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const scope = workspaceScope(ctx);
      const repository = scope.repository(TimeEntriesRepository);
      const existing = await repository.get(input.id);
      if (existing === null) throw notFound(input.id);
      assertCanManage(ctx, existing);
      const [first, second] = await repository.split(input.id, input.at);
      const warnings = await entryOverlapWarnings(scope, [first, second], new Date().toISOString());
      return { entries: [toEntryDto(first), toEntryDto(second)], warnings };
    }),

  merge: permittedProcedure("time:track")
    .input(entryMergeInput)
    .output(entryMutationOutput)
    .mutation(async ({ ctx, input }) => {
      const scope = workspaceScope(ctx);
      await requireOwnedEntries(ctx, scope, input.ids);
      const [firstId, ...restIds] = input.ids;
      if (firstId === undefined) {
        throw new TRPCError({ code: "BAD_REQUEST", message: "A merge needs at least one entry" });
      }
      const { ids: _ids, ...patch } = input;
      const entry = await scope
        .repository(TimeEntriesRepository)
        .merge([firstId, ...restIds], compact(patch));
      const warnings = await entryOverlapWarnings(scope, [entry], new Date().toISOString());
      return { entry: toEntryDto(entry), warnings };
    }),

  bulkUpdate: permittedProcedure("time:track")
    .input(entryBulkUpdateInput)
    .output(
      z.object({
        entries: z.array(entryOutput),
        warnings: z.array(overlapWarningOutput),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const scope = workspaceScope(ctx);
      await requireOwnedEntries(ctx, scope, input.ids);
      const { ids, ...patch } = input;
      const repository = scope.repository(TimeEntriesRepository);
      const updated: TimeEntry[] = [];
      for (const id of ids) {
        updated.push(await repository.update(id, compact(patch)));
      }
      const warnings = await entryOverlapWarnings(scope, updated, new Date().toISOString());
      return { entries: updated.map((row) => toEntryDto(row)), warnings };
    }),
});
