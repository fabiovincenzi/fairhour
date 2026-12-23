import { EntryMergeError, EntrySplitError, InvalidTimeZoneError } from "@fairhour/core";
import { DrizzleQueryError } from "drizzle-orm/errors";
import { PostgresError } from "postgres";
import { describe, expect, it } from "vitest";
import { fakeDatabase } from "../../test/fake-database.ts";
import type { timeEntries } from "../schema/time-entries.ts";
import { forWorkspace } from "./base.ts";
import type { New, Patch, WorkspaceContext } from "./context.ts";
import {
  ConflictError,
  ConstraintViolationError,
  NotFoundError,
  ReferencedRowError,
} from "./errors.ts";
import { TimeEntriesRepository, type TimeEntry } from "./time-entries.ts";

const workspaceId = "00000000-0000-4000-8000-000000000001";
const membershipId = "00000000-0000-4000-8000-000000000002";
const clientId = "00000000-0000-4000-8000-000000000003";
const projectId = "00000000-0000-4000-8000-000000000004";
const taskId = "00000000-0000-4000-8000-000000000005";
const entryId = "00000000-0000-4000-8000-000000000006";
const otherId = "00000000-0000-4000-8000-000000000007";
const tagId = "00000000-0000-4000-8000-000000000008";
const secondTagId = "00000000-0000-4000-8000-000000000009";

const context: WorkspaceContext = {
  workspaceId,
  userId: "user-1",
  membershipId,
  role: "owner",
};

function entryRow(
  overrides: Partial<typeof timeEntries.$inferSelect> = {},
): typeof timeEntries.$inferSelect {
  return {
    id: entryId,
    workspaceId,
    userId: "user-1",
    projectId,
    taskId: null,
    description: "Work",
    startedAt: new Date("2026-01-02T09:00:00Z"),
    endedAt: new Date("2026-01-02T10:00:00Z"),
    durationSeconds: 3600n,
    billable: true,
    source: "web",
    createdAt: new Date("2026-01-02T10:00:00Z"),
    updatedAt: new Date("2026-01-02T10:00:00Z"),
    createdBy: "user-1",
    updatedBy: "user-1",
    deletedAt: null,
    deletedBy: null,
    ...overrides,
  };
}

function input(
  overrides: Partial<New<TimeEntry>> & {
    readonly tagIds?: readonly string[];
  } = {},
): New<TimeEntry> & { readonly tagIds?: readonly string[] } {
  return {
    userId: "user-1",
    projectId: null,
    taskId: null,
    description: "Work",
    startedAt: "2026-01-02T09:00:00Z",
    endedAt: "2026-01-02T10:00:00Z",
    durationSeconds: 3600n,
    billable: true,
    source: "web",
    tagIds: [],
    ...overrides,
  };
}

function repository(...results: Parameters<typeof fakeDatabase>): TimeEntriesRepository {
  return forWorkspace(fakeDatabase(...results).db, context).repository(TimeEntriesRepository);
}

function conflictError(constraint: string): DrizzleQueryError {
  return new DrizzleQueryError(
    "insert",
    [],
    new PostgresError({ code: "23505", table_name: "time_entries", constraint_name: constraint }),
  );
}

function cursor(startedAt: string, id: string): string {
  return Buffer.from(JSON.stringify({ startedAt, id }), "utf8").toString("base64url");
}

function tagRow(timeEntryId: string, tag: string) {
  return { timeEntryId, tagId: tag };
}

describe("time entries repository mapping", () => {
  it("maps a row with tags, timestamps and nullable fields", async () => {
    const entry = await repository(
      [entryRow()],
      [tagRow(entryId, tagId), tagRow(entryId, secondTagId)],
    ).get(entryId);
    expect(entry).toMatchObject({
      id: entryId,
      workspaceId,
      userId: "user-1",
      projectId,
      taskId: null,
      description: "Work",
      startedAt: "2026-01-02T09:00:00.000Z",
      endedAt: "2026-01-02T10:00:00.000Z",
      durationSeconds: 3600n,
      billable: true,
      source: "web",
      createdAt: "2026-01-02T10:00:00.000Z",
      createdBy: "user-1",
      deletedAt: null,
      deletedBy: null,
    });
    expect(entry?.tagIds).toEqual([tagId, secondTagId]);

    const running = await repository([
      entryRow({
        endedAt: null,
        deletedAt: new Date("2026-01-03T00:00:00Z"),
        deletedBy: "user-2",
        source: "desktop",
      }),
    ]).get(entryId);
    expect(running).toMatchObject({
      endedAt: null,
      deletedAt: "2026-01-03T00:00:00.000Z",
      deletedBy: "user-2",
      source: "desktop",
      tagIds: [],
    });
  });

  it("returns null for missing rows and rejects malformed ids", async () => {
    expect(await repository([]).get(entryId)).toBeNull();
    await expect(repository().get("not-a-uuid")).rejects.toThrow();
  });

  it("returns the current running entry across workspaces", async () => {
    expect(await repository([]).current()).toBeNull();
    const current = await repository(
      [entryRow({ workspaceId: otherId, endedAt: null })],
      [tagRow(entryId, tagId)],
    ).current();
    expect(current).toMatchObject({ id: entryId, workspaceId: otherId, endedAt: null });
    expect(current?.tagIds).toEqual([tagId]);
  });
});

describe("time entries repository listing", () => {
  it("lists with every filter, cursor, tag query and pagination", async () => {
    const page = await repository(
      [entryRow(), entryRow({ id: otherId })],
      [tagRow(entryId, tagId)],
    ).list({
      limit: 1,
      from: "2026-01-01T00:00:00Z",
      to: "2026-01-05T00:00:00Z",
      userId: "user-1",
      clientId,
      projectId,
      taskId,
      tagIds: [tagId, tagId],
      billable: true,
      includeDeleted: true,
      includeArchived: true,
      cursor: cursor("2026-01-03T00:00:00.000Z", otherId),
    });
    expect(page.items).toHaveLength(1);
    expect(page.items[0]?.tagIds).toEqual([tagId]);
    expect(page.nextCursor).toBe(cursor("2026-01-02T09:00:00.000Z", entryId));
  });

  it("returns an empty page without a tag query when there are no rows", async () => {
    expect(await repository([]).list()).toEqual({ items: [], nextCursor: null });
    expect(await repository([]).list({ tagIds: [] })).toEqual({ items: [], nextCursor: null });
  });

  it("returns the last page without a cursor", async () => {
    const page = await repository([entryRow()], []).list({ limit: 2 });
    expect(page.items).toHaveLength(1);
    expect(page.nextCursor).toBeNull();
  });

  it("clamps strange limits", async () => {
    expect((await repository([]).list({ limit: -5 })).items).toEqual([]);
    expect((await repository([]).list({ limit: 999 })).items).toEqual([]);
  });

  it("rejects an inverted range and malformed cursors", async () => {
    await expect(
      repository().list({ from: "2026-01-05T00:00:00Z", to: "2026-01-01T00:00:00Z" }),
    ).rejects.toThrow(/from must not be after to/);
    await expect(repository().list({ cursor: "not-json" })).rejects.toThrow();
    await expect(repository().list({ cursor: cursor("not-a-date", entryId) })).rejects.toThrow();
  });
});

describe("time entries repository creates", () => {
  it("creates a simple entry and fills defaults", async () => {
    const created = await repository([entryRow()]).create(input());
    expect(created.id).toBe(entryId);
    expect(created.tagIds).toEqual([]);

    const defaults = await repository([
      entryRow({ userId: "user-1", description: "", endedAt: null, durationSeconds: 0n }),
    ]).create({ startedAt: "2026-01-02T09:00:00Z" } as unknown as New<TimeEntry>);
    expect(defaults.userId).toBe("user-1");
    expect(defaults.description).toBe("");
    expect(defaults.billable).toBe(true);
    expect(defaults.source).toBe("web");
    expect(defaults.endedAt).toBeNull();
    expect(defaults.durationSeconds).toBe(0n);
  });

  it("checks references and tags before inserting", async () => {
    const created = await repository(
      [{ archivedAt: null }],
      [{ archivedAt: null }],
      [{ id: tagId, archivedAt: null }],
      [entryRow({ taskId })],
    ).create(input({ projectId, taskId, tagIds: [tagId, tagId] }));
    expect(created.tagIds).toEqual([tagId]);

    const missingRows = await repository([], [entryRow()]).create(input({ projectId }));
    expect(missingRows.id).toBe(entryId);

    const missingTask = await repository([{ archivedAt: null }], [], [entryRow({ taskId })]).create(
      input({ projectId, taskId }),
    );
    expect(missingTask.id).toBe(entryId);
  });

  it("rejects archived references and tags", async () => {
    await expect(
      repository([{ archivedAt: new Date() }]).create(input({ projectId })),
    ).rejects.toBeInstanceOf(ReferencedRowError);
    await expect(
      repository([{ archivedAt: null }], [{ archivedAt: new Date() }]).create(
        input({ projectId, taskId }),
      ),
    ).rejects.toBeInstanceOf(ReferencedRowError);
    await expect(
      repository([{ id: tagId, archivedAt: new Date() }]).create(input({ tagIds: [tagId] })),
    ).rejects.toBeInstanceOf(ReferencedRowError);
    await expect(repository([]).create(input({ tagIds: [tagId] }))).rejects.toBeInstanceOf(
      ReferencedRowError,
    );
  });

  it("validates input and maps write failures", async () => {
    await expect(repository().create(input({ projectId: null, taskId }))).rejects.toThrow(
      /task entry requires a project/,
    );
    await expect(
      repository().create(
        input({ startedAt: "2026-01-02T10:00:00Z", endedAt: "2026-01-02T10:00:00Z" }),
      ),
    ).rejects.toThrow(/end after it starts/);
    await expect(repository().create(input({ durationSeconds: -1n }))).rejects.toThrow();
    await expect(
      repository().create(input({ startedAt: "2026-13-02T10:00:00Z" })),
    ).rejects.toThrow();

    await expect(
      repository(conflictError("time_entries_pkey")).create(input()),
    ).rejects.toBeInstanceOf(ConflictError);
    await expect(repository([]).create(input())).rejects.toThrow(
      /time entries insert returned no row/,
    );
  });
});

describe("time entries repository updates", () => {
  it("merges a patch with the stored row and keeps tags when not given", async () => {
    const updated = await repository(
      [entryRow()],
      [tagRow(entryId, tagId)],
      [entryRow({ description: "Updated" })],
    ).update(entryId, { description: "Updated", durationSeconds: 1n });
    expect(updated.description).toBe("Updated");
    expect(updated.tagIds).toEqual([tagId]);
  });

  it("ignores undefined patch fields", async () => {
    const updated = await repository([entryRow()], [], [entryRow({ description: "Kept" })]).update(
      entryId,
      { description: undefined } as unknown as Patch<TimeEntry>,
    );
    expect(updated.description).toBe("Kept");
  });

  it("checks changed references and replaces tags", async () => {
    const updated = await repository(
      [entryRow({ projectId: null, taskId: null })],
      [],
      [{ archivedAt: null }],
      [{ archivedAt: null }],
      [{ id: secondTagId, archivedAt: null }],
      [entryRow({ projectId, taskId })],
    ).update(entryId, {
      projectId,
      taskId,
      tagIds: [secondTagId],
      description: "Changed",
    });
    expect(updated.projectId).toBe(projectId);
    expect(updated.tagIds).toEqual([secondTagId]);
  });

  it("rejects missing rows, invalid merges and archived references", async () => {
    await expect(repository([]).update(entryId, { description: "x" })).rejects.toBeInstanceOf(
      NotFoundError,
    );
    await expect(
      repository([entryRow()], []).update(entryId, {
        endedAt: "2026-01-02T08:00:00Z",
      }),
    ).rejects.toThrow(/end after it starts/);
    await expect(
      repository([entryRow({ projectId: null })], [], [{ archivedAt: new Date() }]).update(
        entryId,
        { projectId },
      ),
    ).rejects.toBeInstanceOf(ReferencedRowError);
    await expect(
      repository([entryRow()], [], [{ archivedAt: new Date() }]).update(entryId, { taskId }),
    ).rejects.toBeInstanceOf(ReferencedRowError);
    await expect(
      repository([entryRow()], [], [{ id: tagId, archivedAt: new Date() }]).update(entryId, {
        tagIds: [tagId],
      }),
    ).rejects.toBeInstanceOf(ReferencedRowError);
    await expect(
      repository([entryRow()], [], []).update(entryId, { description: "Gone" }),
    ).rejects.toBeInstanceOf(NotFoundError);
    await expect(
      repository(
        [entryRow()],
        [],
        new DrizzleQueryError(
          "update",
          [],
          new PostgresError({ code: "23503", table_name: "time_entries" }),
        ),
      ).update(entryId, { description: "Referenced" }),
    ).rejects.toBeInstanceOf(ReferencedRowError);
  });
});

describe("time entries repository delete and restore", () => {
  it("soft deletes and restores entries", async () => {
    await expect(
      repository(
        [entryRow()],
        [],
        [entryRow({ deletedAt: new Date("2026-01-03T00:00:00Z") })],
      ).delete(entryId),
    ).resolves.toBeUndefined();
    await expect(repository([]).delete(entryId)).rejects.toBeInstanceOf(NotFoundError);

    const restored = await repository(
      [entryRow({ deletedAt: new Date("2026-01-03T00:00:00Z") })],
      [tagRow(entryId, tagId)],
      [entryRow({ deletedAt: null })],
    ).restore(entryId);
    expect(restored.deletedAt).toBeNull();
    expect(restored.tagIds).toEqual([tagId]);
    await expect(repository([]).restore(entryId)).rejects.toBeInstanceOf(NotFoundError);
  });

  it("maps delete and restore conflicts", async () => {
    await expect(
      repository([entryRow()], [], conflictError("time_entries_one_running_per_user")).delete(
        entryId,
      ),
    ).rejects.toBeInstanceOf(ConflictError);
    await expect(
      repository([entryRow()], [], conflictError("time_entries_one_running_per_user")).restore(
        entryId,
      ),
    ).rejects.toBeInstanceOf(ConflictError);
  });
});

describe("time entries repository timer", () => {
  it("starts a timer with no previous running entry", async () => {
    const started = await repository([], [entryRow({ endedAt: null, durationSeconds: 0n })]).start({
      startedAt: "2026-01-02T09:00:00Z",
    });
    expect(started.endedAt).toBeNull();
    expect(started.durationSeconds).toBe(0n);
  });

  it("starts with references, tags and a previous running entry stopped at the new start", async () => {
    const old = entryRow({
      id: otherId,
      startedAt: new Date("2026-01-02T08:00:00Z"),
      endedAt: null,
      durationSeconds: 0n,
    });
    const stoppedOld = entryRow({
      id: otherId,
      startedAt: new Date("2026-01-02T08:00:00Z"),
      endedAt: new Date("2026-01-02T09:00:00Z"),
      durationSeconds: 3600n,
    });
    const started = await repository(
      [{ archivedAt: null }],
      [{ archivedAt: null }],
      [{ id: tagId, archivedAt: null }],
      [old],
      [],
      [stoppedOld],
      [],
      [entryRow({ taskId, endedAt: null, durationSeconds: 0n })],
    ).start({
      startedAt: "2026-01-02T09:00:00Z",
      projectId,
      taskId,
      tagIds: [tagId],
      description: "New",
    });
    expect(started.tagIds).toEqual([tagId]);
    expect(started.endedAt).toBeNull();
  });

  it("clamps the stop of a previous timer started at the same instant", async () => {
    const old = entryRow({
      id: otherId,
      startedAt: new Date("2026-01-02T09:00:00Z"),
      endedAt: null,
      durationSeconds: 0n,
    });
    const stoppedOld = entryRow({
      id: otherId,
      startedAt: new Date("2026-01-02T09:00:00Z"),
      endedAt: new Date("2026-01-02T09:00:01Z"),
      durationSeconds: 1n,
    });
    const started = await repository(
      [old],
      [],
      [stoppedOld],
      [],
      [entryRow({ endedAt: null, durationSeconds: 0n })],
    ).start({ startedAt: "2026-01-02T09:00:00Z" });
    expect(started.id).toBe(entryId);
  });

  it("retries a concurrent start conflict and gives up after the limit", async () => {
    const conflict = conflictError("time_entries_one_running_per_user");
    const started = await repository(
      [],
      conflict,
      [],
      [entryRow({ endedAt: null, durationSeconds: 0n })],
    ).start({ startedAt: "2026-01-02T09:00:00Z" });
    expect(started.id).toBe(entryId);

    const attempts = Array.from({ length: 5 }, () => [[], conflict] as const).flat();
    await expect(
      repository(...attempts).start({ startedAt: "2026-01-02T09:00:00Z" }),
    ).rejects.toBeInstanceOf(ConflictError);

    await expect(
      repository(
        [],
        new DrizzleQueryError(
          "insert",
          [],
          new PostgresError({ code: "23514", table_name: "time_entries" }),
        ),
      ).start({ startedAt: "2026-01-02T09:00:00Z" }),
    ).rejects.toBeInstanceOf(ConstraintViolationError);
  });

  it("validates start input and insert results", async () => {
    await expect(repository().start({ startedAt: "2026-01-02T09:00:00Z", taskId })).rejects.toThrow(
      /task entry requires a project/,
    );
    await expect(repository([], []).start({ startedAt: "2026-01-02T09:00:00Z" })).rejects.toThrow(
      /insert returned no row/,
    );
  });

  it("stops the current entry or a specific entry", async () => {
    const running = entryRow({
      endedAt: null,
      durationSeconds: 0n,
    });
    const stopped = await repository([running], [entryRow()], [tagRow(entryId, tagId)]).stop({
      endedAt: "2026-01-02T10:00:00Z",
    });
    expect(stopped.durationSeconds).toBe(3600n);
    expect(stopped.tagIds).toEqual([tagId]);

    const explicit = await repository([running], [entryRow()], []).stop({
      entryId,
      endedAt: "2026-01-02T10:00:00Z",
    });
    expect(explicit.id).toBe(entryId);
  });

  it("rejects stopping when nothing runs or the end is not after the start", async () => {
    await expect(repository([]).stop({ endedAt: "2026-01-02T10:00:00Z" })).rejects.toBeInstanceOf(
      NotFoundError,
    );
    await expect(
      repository([]).stop({ entryId, endedAt: "2026-01-02T10:00:00Z" }),
    ).rejects.toBeInstanceOf(NotFoundError);
    await expect(
      repository([entryRow({ endedAt: null })]).stop({
        endedAt: "2026-01-02T09:00:00Z",
      }),
    ).rejects.toBeInstanceOf(ConstraintViolationError);
    await expect(
      repository([entryRow({ endedAt: null })], []).stop({
        endedAt: "2026-01-02T10:00:00Z",
      }),
    ).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe("time entries repository split and merge", () => {
  it("splits a stopped entry into two parts with tags", async () => {
    const firstRow = entryRow({
      endedAt: new Date("2026-01-02T09:30:00Z"),
      durationSeconds: 1800n,
    });
    const secondRow = entryRow({
      id: otherId,
      startedAt: new Date("2026-01-02T09:30:00Z"),
      durationSeconds: 1800n,
    });
    const [first, second] = await repository(
      [entryRow({ projectId: null, taskId: null })],
      [tagRow(entryId, tagId)],
      [firstRow],
      [secondRow],
    ).split(entryId, "2026-01-02T09:30:00Z");
    expect(first.id).toBe(entryId);
    expect(first.durationSeconds).toBe(1800n);
    expect(second.startedAt).toBe("2026-01-02T09:30:00.000Z");
    expect(second.tagIds).toEqual([tagId]);
    expect(first.tagIds).toEqual([tagId]);
  });

  it("rejects splitting running, missing or out-of-range entries", async () => {
    await expect(
      repository([entryRow({ endedAt: null })]).split(entryId, "2026-01-02T09:30:00Z"),
    ).rejects.toBeInstanceOf(ConstraintViolationError);
    await expect(repository([]).split(entryId, "2026-01-02T09:30:00Z")).rejects.toBeInstanceOf(
      NotFoundError,
    );
    await expect(
      repository([entryRow()], []).split(entryId, "2026-01-02T08:00:00Z"),
    ).rejects.toBeInstanceOf(EntrySplitError);
    await expect(repository().split(entryId, "not-a-date")).rejects.toThrow();
    await expect(
      repository([entryRow()], [], []).split(entryId, "2026-01-02T09:30:00Z"),
    ).rejects.toBeInstanceOf(NotFoundError);
    await expect(
      repository(
        [entryRow()],
        [],
        [entryRow({ endedAt: new Date("2026-01-02T09:30:00Z") })],
        [],
      ).split(entryId, "2026-01-02T09:30:00Z"),
    ).rejects.toThrow(/insert returned no row/);
  });

  it("merges touching entries, joins descriptions and tags and deletes the others", async () => {
    const first = entryRow({
      description: "First",
      endedAt: new Date("2026-01-02T09:00:00Z"),
      durationSeconds: 0n,
    });
    const second = entryRow({
      id: otherId,
      description: "Second",
      startedAt: new Date("2026-01-02T09:00:00Z"),
      endedAt: new Date("2026-01-02T10:00:00Z"),
    });
    const mergedRow = entryRow({
      description: "First / Second",
      endedAt: new Date("2026-01-02T10:00:00Z"),
    });
    const merged = await repository(
      [second, first],
      [tagRow(entryId, tagId), tagRow(otherId, secondTagId)],
      [mergedRow],
    ).merge([second.id, first.id]);
    expect(merged.description).toBe("First / Second");
    expect([...(merged.tagIds ?? [])].sort()).toEqual([tagId, secondTagId].sort());
    expect(merged.durationSeconds).toBe(3600n);
  });

  it("merges one entry and applies a patch with changed references and tags", async () => {
    const single = await repository([entryRow()], [], [entryRow({ description: "Patched" })]).merge(
      [entryId],
      { description: "Patched" },
    );
    expect(single.description).toBe("Patched");

    const patched = await repository(
      [entryRow({ projectId: null, endedAt: new Date("2026-01-02T10:00:00Z") })],
      [],
      [{ archivedAt: null }],
      [{ archivedAt: null }],
      [{ id: secondTagId, archivedAt: null }],
      [entryRow({ projectId, taskId })],
    ).merge([entryId], {
      projectId,
      taskId,
      tagIds: [secondTagId],
      description: "Patched",
    });
    expect(patched.projectId).toBe(projectId);
    expect(patched.tagIds).toEqual([secondTagId]);
  });

  it("rejects invalid merge input, mismatched entries and missing entries", async () => {
    await expect(repository().merge([] as unknown as [string])).rejects.toThrow();
    await expect(repository().merge([entryId, entryId])).rejects.toThrow(/distinct/);
    await expect(repository([entryRow()]).merge([entryId, otherId])).rejects.toBeInstanceOf(
      NotFoundError,
    );

    const billable = entryRow();
    const nonBillable = entryRow({
      id: otherId,
      billable: false,
      startedAt: new Date("2026-01-02T09:00:00Z"),
      endedAt: new Date("2026-01-02T10:00:00Z"),
    });
    await expect(
      repository([billable, nonBillable], []).merge([entryId, otherId]),
    ).rejects.toBeInstanceOf(EntryMergeError);

    const running = entryRow({ endedAt: null });
    const other = entryRow({ id: otherId });
    await expect(repository([running, other], []).merge([entryId, otherId])).rejects.toBeInstanceOf(
      ConstraintViolationError,
    );
    await expect(repository([entryRow()], [], [], []).merge([entryId])).rejects.toThrow(
      /insert returned no row|not found/,
    );
  });

  it("merges entries with equal start instants in input order", async () => {
    const first = entryRow({
      startedAt: new Date("2026-01-02T09:00:00Z"),
      endedAt: new Date("2026-01-02T10:00:00Z"),
      description: "A",
    });
    const second = entryRow({
      id: otherId,
      startedAt: new Date("2026-01-02T09:00:00Z"),
      endedAt: new Date("2026-01-02T11:00:00Z"),
      description: "B",
    });
    const merged = await repository(
      [second, first],
      [],
      [entryRow({ description: "A / B" })],
    ).merge([second.id, first.id]);
    expect(merged.description).toBe("A / B");
  });
});

describe("time entries repository overlaps and billing", () => {
  it("finds overlapping entries with tags and an exclusion", async () => {
    const found = await repository([entryRow()], [tagRow(entryId, tagId)]).findOverlaps({
      from: "2026-01-02T08:00:00Z",
      to: "2026-01-02T11:00:00Z",
      excludeId: otherId,
    });
    expect(found.map((item) => item.id)).toEqual([entryId]);
    expect(found[0]?.tagIds).toEqual([tagId]);
  });

  it("handles empty overlaps and invalid ranges", async () => {
    expect(
      await repository([]).findOverlaps({
        from: "2026-01-02T08:00:00Z",
        to: "2026-01-02T11:00:00Z",
      }),
    ).toEqual([]);
    await expect(
      repository().findOverlaps({
        from: "2026-01-02T12:00:00Z",
        to: "2026-01-02T08:00:00Z",
      }),
    ).rejects.toThrow(/from must not be after to/);
  });

  it("maps billable entries for a local period and filters the rest", async () => {
    const inPeriod = entryRow({
      id: entryId,
      projectId,
      taskId,
      startedAt: new Date("2031-06-02T08:00:00Z"),
      endedAt: new Date("2031-06-02T09:00:00Z"),
    });
    const noTask = entryRow({
      id: otherId,
      projectId,
      taskId: null,
      startedAt: new Date("2031-06-02T09:00:00Z"),
      endedAt: new Date("2031-06-02T10:00:00Z"),
    });
    const outsideBefore = entryRow({
      id: "00000000-0000-4000-8000-000000000010",
      startedAt: new Date("2031-06-01T08:00:00Z"),
      endedAt: new Date("2031-06-01T09:00:00Z"),
    });
    const outsideAfter = entryRow({
      id: "00000000-0000-4000-8000-000000000011",
      startedAt: new Date("2031-06-05T08:00:00Z"),
      endedAt: new Date("2031-06-05T09:00:00Z"),
    });
    const running = entryRow({ endedAt: null });
    const noProject = entryRow({ projectId: null });
    const billable = await repository([
      { entry: inPeriod, taskName: "Task" },
      { entry: noTask, taskName: null },
      { entry: outsideBefore, taskName: null },
      { entry: outsideAfter, taskName: null },
      { entry: running, taskName: null },
      { entry: noProject, taskName: null },
    ]).listBillable({
      clientId,
      periodFrom: "2031-06-02",
      periodTo: "2031-06-02",
      timeZone: "UTC",
    });
    expect(billable).toEqual([
      {
        id: entryId,
        projectId,
        taskId,
        taskName: "Task",
        description: "Work",
        start: "2031-06-02T08:00:00.000Z",
        end: "2031-06-02T09:00:00.000Z",
      },
      {
        id: otherId,
        projectId,
        description: "Work",
        start: "2031-06-02T09:00:00.000Z",
        end: "2031-06-02T10:00:00.000Z",
      },
    ]);
  });

  it("handles empty billable lists and rejects invalid input", async () => {
    expect(
      await repository([]).listBillable({
        clientId,
        periodFrom: "2031-06-02",
        periodTo: "2031-06-02",
        timeZone: "UTC",
      }),
    ).toEqual([]);
    await expect(
      repository().listBillable({
        clientId,
        periodFrom: "2031-06-03",
        periodTo: "2031-06-02",
        timeZone: "UTC",
      }),
    ).rejects.toThrow(/periodFrom must not be after periodTo/);
    await expect(
      repository().listBillable({
        clientId,
        periodFrom: "2031-06-02",
        periodTo: "2031-06-03",
        timeZone: "Mars/Olympus",
      }),
    ).rejects.toBeInstanceOf(InvalidTimeZoneError);
  });
});
