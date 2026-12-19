import { randomUUID } from "node:crypto";
import { EntryMergeError, EntrySplitError, InvalidTimeZoneError } from "@fairhour/core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { forWorkspace } from "../src/repositories/base.ts";
import type { New, WorkspaceContext } from "../src/repositories/context.ts";
import {
  ConflictError,
  ConstraintViolationError,
  NotFoundError,
  ReferencedRowError,
} from "../src/repositories/errors.ts";
import { TimeEntriesRepository, type TimeEntry } from "../src/repositories/time-entries.ts";
import { createTestDatabase, type TestDatabase } from "./harness.ts";
import {
  createClient,
  createMembership,
  createProject,
  createTask,
  createUser,
  createWorkspace,
} from "./repository-fixtures.ts";
import { describeTenantIsolation } from "./tenant-isolation.ts";

let database: TestDatabase;
let context: WorkspaceContext;
let secondContext: WorkspaceContext;
let clientId: string;
let projectId: string;
let taskId: string;
let secondClientId: string;
let secondProjectId: string;

beforeAll(async () => {
  database = await createTestDatabase();
  const userId = await createUser(database);
  const workspaceId = await createWorkspace(database, "time-entries");
  const secondWorkspaceId = await createWorkspace(database, "time-entries-other");
  context = await createMembership(database, workspaceId, userId);
  secondContext = await createMembership(database, secondWorkspaceId, userId);
  clientId = await createClient(database, workspaceId);
  projectId = await createProject(database, workspaceId, clientId);
  taskId = await createTask(database, workspaceId, projectId);
  secondClientId = await createClient(database, secondWorkspaceId);
  secondProjectId = await createProject(database, secondWorkspaceId, secondClientId);
});

afterAll(async () => {
  await database.drop();
});

function repository(workspace: WorkspaceContext = context): TimeEntriesRepository {
  return forWorkspace(database.db, workspace).repository(TimeEntriesRepository);
}

async function freshSession(workspaceId = context.workspaceId): Promise<{
  readonly ctx: WorkspaceContext;
  readonly userId: string;
}> {
  const userId = await createUser(database);
  const ctx = await createMembership(database, workspaceId, userId);
  return { ctx, userId };
}

async function createTag(
  workspaceId = context.workspaceId,
  name = `Tag ${randomUUID()}`,
): Promise<string> {
  const [row] = await database.sql<{ id: string }[]>`
    insert into tags (workspace_id, name) values (${workspaceId}, ${name}) returning id
  `;
  if (row === undefined) throw new Error("tag insert returned no row");
  return row.id;
}

function entryInput(
  overrides: Partial<New<TimeEntry>> & { readonly tagIds?: readonly string[] } = {},
): New<TimeEntry> & {
  readonly tagIds?: readonly string[];
} {
  return {
    userId: context.userId,
    projectId,
    taskId: null,
    description: `Entry ${randomUUID()}`,
    startedAt: "2026-01-02T09:00:00Z",
    endedAt: "2026-01-02T10:00:00Z",
    durationSeconds: 3600n,
    billable: true,
    source: "web",
    tagIds: [],
    ...overrides,
  };
}

describeTenantIsolation<TimeEntry>({
  name: "time entries",
  setup: async () => {
    const secondRepository = repository(secondContext);
    const foreign = await secondRepository.create(
      entryInput({
        userId: secondContext.userId,
        projectId: secondProjectId,
        description: `Foreign ${randomUUID()}`,
        startedAt: "2026-02-01T08:00:00Z",
        endedAt: "2026-02-01T09:00:00Z",
      }),
    );
    const firstRepository = repository();
    return {
      foreignId: foreign.id,
      get: (id: string) => firstRepository.get(id),
      update: (id: string) => firstRepository.update(id, { description: `Stolen ${randomUUID()}` }),
      remove: (id: string) => firstRepository.delete(id),
      readForeign: () => secondRepository.get(foreign.id),
    };
  },
});

describe("time entries repository", () => {
  it("creates a manual entry with maintained duration and tags", async () => {
    const entries = repository();
    const tagId = await createTag();
    const created = await entries.create(
      entryInput({
        taskId,
        description: "Design review",
        startedAt: "2026-01-02T09:00:00Z",
        endedAt: "2026-01-02T10:30:15Z",
        durationSeconds: 1n,
        tagIds: [tagId, tagId],
      }),
    );

    expect(created.durationSeconds).toBe(5415n);
    expect(created.tagIds).toEqual([tagId]);
    expect(created.startedAt).toBe("2026-01-02T09:00:00.000Z");
    expect(created.endedAt).toBe("2026-01-02T10:30:15.000Z");
    expect(created.createdBy).toBe(context.userId);
    expect(await entries.get(created.id)).toEqual(created);
  });

  it("defaults omitted create fields and validates the entry", async () => {
    const entries = repository();
    const created = await entries.create({
      userId: context.userId,
      projectId: null,
      taskId: null,
      description: "",
      startedAt: "2026-01-03T09:00:00Z",
      endedAt: null,
      durationSeconds: 0n,
      billable: true,
      source: "web",
    });
    expect(created.description).toBe("");
    expect(created.billable).toBe(true);
    expect(created.source).toBe("web");
    expect(created.endedAt).toBeNull();
    expect(created.durationSeconds).toBe(0n);
    await entries.delete(created.id);
    await expect(entries.create(entryInput({ projectId: null, taskId }))).rejects.toThrow(
      /task entry requires a project/,
    );
    await expect(
      entries.create(
        entryInput({
          startedAt: "2026-01-02T10:00:00Z",
          endedAt: "2026-01-02T10:00:00Z",
        }),
      ),
    ).rejects.toThrow(/end after it starts/);
  });

  it("lists by range with filters, tag intersection and a keyset cursor", async () => {
    const entries = repository();
    const listProjectId = await createProject(database, context.workspaceId, clientId);
    const listTaskId = await createTask(database, context.workspaceId, listProjectId);
    const firstTag = await createTag();
    const secondTag = await createTag();
    const flagged = await entries.create(
      entryInput({
        projectId: listProjectId,
        taskId: listTaskId,
        description: "Range A",
        startedAt: "2030-01-10T08:00:00Z",
        endedAt: "2030-01-10T09:00:00Z",
        billable: false,
        tagIds: [firstTag, secondTag],
      }),
    );
    const middle = await entries.create(
      entryInput({
        projectId: listProjectId,
        description: "Range B",
        startedAt: "2030-01-10T09:00:00Z",
        endedAt: "2030-01-10T10:00:00Z",
        tagIds: [firstTag],
      }),
    );
    const latest = await entries.create(
      entryInput({
        projectId: listProjectId,
        description: "Range C",
        startedAt: "2030-01-10T10:00:00Z",
        endedAt: "2030-01-10T11:00:00Z",
      }),
    );

    const range = await entries.list({
      projectId: listProjectId,
      from: "2030-01-10T08:00:00Z",
      to: "2030-01-10T10:00:00Z",
    });
    expect(range.items.map((item) => item.id)).toEqual([middle.id, flagged.id]);

    const filtered = await entries.list({
      clientId,
      projectId: listProjectId,
      taskId: listTaskId,
      userId: context.userId,
      billable: false,
      tagIds: [firstTag, secondTag],
    });
    expect(filtered.items.map((item) => item.id)).toEqual([flagged.id]);

    const firstPage = await entries.list({ projectId: listProjectId, limit: 2 });
    expect(firstPage.items.map((item) => item.id)).toEqual([latest.id, middle.id]);
    expect(firstPage.nextCursor).not.toBeNull();
    const secondPage = await entries.list({
      projectId: listProjectId,
      limit: 2,
      cursor: firstPage.nextCursor ?? "",
    });
    expect(secondPage.items.map((item) => item.id)).toEqual([flagged.id]);
    expect(secondPage.nextCursor).toBeNull();

    await expect(
      entries.list({
        projectId: listProjectId,
        from: "2030-01-11T00:00:00Z",
        to: "2030-01-10T00:00:00Z",
      }),
    ).rejects.toThrow(/from must not be after to/);
  });

  it("starts and stops the timer, stopping the previous running entry atomically", async () => {
    const session = await freshSession();
    const entries = repository(session.ctx);
    const tagId = await createTag();
    const first = await entries.start({
      startedAt: "2026-03-01T08:00:00Z",
      projectId,
      taskId,
      description: "First",
      tagIds: [tagId],
    });
    expect(first.endedAt).toBeNull();
    expect(first.durationSeconds).toBe(0n);
    expect(first.tagIds).toEqual([tagId]);
    expect(await entries.current()).toMatchObject({ id: first.id });

    const second = await entries.start({
      startedAt: "2026-03-01T09:00:00Z",
      description: "Second",
    });
    expect(second.id).not.toBe(first.id);
    const stoppedFirst = await entries.get(first.id);
    expect(stoppedFirst).toMatchObject({
      id: first.id,
      endedAt: "2026-03-01T09:00:00.000Z",
      durationSeconds: 3600n,
    });
    expect(await entries.current()).toMatchObject({ id: second.id });

    const stopped = await entries.stop({ endedAt: "2026-03-01T10:15:00Z" });
    expect(stopped).toMatchObject({
      id: second.id,
      endedAt: "2026-03-01T10:15:00.000Z",
      durationSeconds: 4500n,
    });
    expect(await entries.current()).toBeNull();
    await expect(entries.stop({ endedAt: "2026-03-01T11:00:00Z" })).rejects.toBeInstanceOf(
      NotFoundError,
    );

    const third = await entries.start({ startedAt: "2026-03-01T11:00:00Z" });
    const explicit = await entries.stop({
      entryId: third.id,
      endedAt: "2026-03-01T11:30:00Z",
    });
    expect(explicit.durationSeconds).toBe(1800n);
    await expect(
      entries.stop({ entryId: third.id, endedAt: "2026-03-01T12:00:00Z" }),
    ).rejects.toBeInstanceOf(NotFoundError);
    await expect(
      entries.stop({ entryId: third.id, endedAt: "2026-03-01T10:00:00Z" }),
    ).rejects.toBeInstanceOf(NotFoundError);

    const fourth = await entries.start({ startedAt: "2026-03-01T12:00:00Z" });
    await expect(
      entries.stop({ entryId: fourth.id, endedAt: "2026-03-01T11:59:59Z" }),
    ).rejects.toMatchObject({ code: "constraint-violation" });
    await entries.stop({ entryId: fourth.id, endedAt: "2026-03-01T12:05:00Z" });
  });

  it("keeps one running timer per user across workspaces", async () => {
    const session = await freshSession();
    const userId = session.userId;
    const otherMembership = await createMembership(database, secondContext.workspaceId, userId);
    const firstEntries = repository(session.ctx);
    const secondEntries = repository(otherMembership);

    const first = await firstEntries.start({ startedAt: "2026-03-02T08:00:00Z" });
    const second = await secondEntries.start({ startedAt: "2026-03-02T09:00:00Z" });

    expect((await firstEntries.get(first.id))?.endedAt).toBe("2026-03-02T09:00:00.000Z");
    expect(await firstEntries.current()).toMatchObject({ id: second.id });
    expect(await secondEntries.current()).toMatchObject({ id: second.id });
    await secondEntries.stop({ endedAt: "2026-03-02T09:30:00Z" });
  });

  it("never leaves two running timers after concurrent starts", async () => {
    const session = await freshSession();
    const entries = repository(session.ctx);
    const startedAt = "2026-03-03T08:00:00Z";
    const results = await Promise.all([
      entries.start({ startedAt, description: "Concurrent A" }),
      entries.start({ startedAt, description: "Concurrent B" }),
    ]);
    expect(results).toHaveLength(2);

    const rows = await database.sql<{ id: string }[]>`
      select id from time_entries
      where user_id = ${session.userId} and ended_at is null and deleted_at is null
    `;
    expect(rows).toHaveLength(1);
    const current = await entries.current();
    expect(current).not.toBeNull();
    expect(rows[0]?.id).toBe(current?.id);
    await entries.stop({ endedAt: "2026-03-03T09:00:00Z" });
  });

  it("keeps one running timer when parallel outer transactions start timers", async () => {
    const session = await freshSession();
    const scope = forWorkspace(database.db, session.ctx);
    const startedAt = "2026-03-04T08:00:00Z";
    const results = await Promise.all([
      scope.transaction((tx) =>
        tx.repository(TimeEntriesRepository).start({ startedAt, description: "Outer A" }),
      ),
      scope.transaction((tx) =>
        tx.repository(TimeEntriesRepository).start({ startedAt, description: "Outer B" }),
      ),
    ]);
    expect(results).toHaveLength(2);
    const rows = await database.sql<{ id: string }[]>`
      select id from time_entries
      where user_id = ${session.userId} and ended_at is null and deleted_at is null
    `;
    expect(rows).toHaveLength(1);
    await repository(session.ctx).stop({ endedAt: "2026-03-04T09:00:00Z" });
  });

  it("updates fields and replaces tags", async () => {
    const entries = repository();
    const firstTag = await createTag();
    const secondTag = await createTag();
    const thirdTag = await createTag();
    const created = await entries.create(
      entryInput({
        description: "Original",
        tagIds: [firstTag, secondTag],
      }),
    );

    const updated = await entries.update(created.id, {
      description: "Updated",
      startedAt: "2026-01-02T08:30:00Z",
      endedAt: "2026-01-02T10:00:00Z",
      tagIds: [secondTag, thirdTag],
    });
    expect(updated).toMatchObject({
      id: created.id,
      description: "Updated",
      startedAt: "2026-01-02T08:30:00.000Z",
      durationSeconds: 5400n,
    });
    expect([...(updated.tagIds ?? [])].sort()).toEqual([secondTag, thirdTag].sort());

    const cleared = await entries.update(created.id, { tagIds: [] });
    expect(cleared.tagIds).toEqual([]);
    const kept = await entries.update(created.id, { description: "Kept tags" });
    expect(kept.tagIds).toEqual([]);
    expect(kept.description).toBe("Kept tags");

    await expect(entries.update(created.id, { endedAt: "2026-01-02T08:00:00Z" })).rejects.toThrow(
      /end after it starts/,
    );
    await expect(entries.update(randomUUID(), { description: "Missing" })).rejects.toBeInstanceOf(
      NotFoundError,
    );
  });

  it("soft deletes and restores entries", async () => {
    const entries = repository();
    const tagId = await createTag();
    const created = await entries.create(
      entryInput({
        description: "Deletable",
        startedAt: "2030-02-01T08:00:00Z",
        endedAt: "2030-02-01T09:00:00Z",
        tagIds: [tagId],
      }),
    );

    await entries.delete(created.id);
    expect(await entries.get(created.id)).toBeNull();
    expect(
      (await entries.list({ from: "2030-02-01T00:00:00Z", to: "2030-02-02T00:00:00Z" })).items.some(
        (item) => item.id === created.id,
      ),
    ).toBe(false);
    expect(
      (
        await entries.list({
          from: "2030-02-01T00:00:00Z",
          to: "2030-02-02T00:00:00Z",
          includeDeleted: true,
        })
      ).items.some((item) => item.id === created.id),
    ).toBe(true);
    await expect(entries.delete(created.id)).rejects.toBeInstanceOf(NotFoundError);

    const restored = await entries.restore(created.id);
    expect(restored.id).toBe(created.id);
    expect(restored.deletedAt).toBeNull();
    expect(restored.tagIds).toEqual([tagId]);
    expect(await entries.get(created.id)).toMatchObject({ id: created.id });
    await expect(entries.restore(randomUUID())).rejects.toBeInstanceOf(NotFoundError);
  });

  it("splits a stopped entry in two with core metadata rules", async () => {
    const entries = repository();
    const tagId = await createTag();
    const created = await entries.create(
      entryInput({
        taskId,
        description: "Splittable",
        startedAt: "2026-04-01T08:00:00Z",
        endedAt: "2026-04-01T10:00:00Z",
        tagIds: [tagId],
      }),
    );

    const [first, second] = await entries.split(created.id, "2026-04-01T09:00:00Z");
    expect(first.id).toBe(created.id);
    expect(first.startedAt).toBe("2026-04-01T08:00:00.000Z");
    expect(first.endedAt).toBe("2026-04-01T09:00:00.000Z");
    expect(first.durationSeconds).toBe(3600n);
    expect(second.id).not.toBe(created.id);
    expect(second.startedAt).toBe("2026-04-01T09:00:00.000Z");
    expect(second.endedAt).toBe("2026-04-01T10:00:00.000Z");
    expect(second.durationSeconds).toBe(3600n);
    expect(second).toMatchObject({
      workspaceId: created.workspaceId,
      userId: created.userId,
      projectId: created.projectId,
      taskId: created.taskId,
      description: created.description,
      billable: created.billable,
      source: created.source,
    });
    expect(first.tagIds).toEqual([tagId]);
    expect(second.tagIds).toEqual([tagId]);
    expect(await entries.get(second.id)).toMatchObject({
      id: second.id,
      description: "Splittable",
    });

    await expect(entries.split(created.id, "2026-04-01T07:00:00Z")).rejects.toBeInstanceOf(
      EntrySplitError,
    );
    const running = await entries.create(
      entryInput({
        startedAt: "2026-04-02T08:00:00Z",
        endedAt: null,
      }),
    );
    await expect(entries.split(running.id, "2026-04-02T09:00:00Z")).rejects.toBeInstanceOf(
      ConstraintViolationError,
    );
    await entries.delete(running.id);
  });

  it("merges touching, overlapping and multiple entries with core rules", async () => {
    const entries = repository();
    const firstTag = await createTag();
    const secondTag = await createTag();
    const first = await entries.create(
      entryInput({
        taskId,
        description: "First",
        startedAt: "2030-03-01T08:00:00Z",
        endedAt: "2030-03-01T09:00:00Z",
        tagIds: [firstTag],
      }),
    );
    const second = await entries.create(
      entryInput({
        taskId,
        description: "Second",
        startedAt: "2030-03-01T09:00:00Z",
        endedAt: "2030-03-01T10:00:00Z",
        tagIds: [secondTag],
      }),
    );

    const merged = await entries.merge([second.id, first.id]);
    expect(merged.id).toBe(first.id);
    expect(merged.startedAt).toBe("2030-03-01T08:00:00.000Z");
    expect(merged.endedAt).toBe("2030-03-01T10:00:00.000Z");
    expect(merged.durationSeconds).toBe(7200n);
    expect(merged.description).toBe("First / Second");
    expect([...(merged.tagIds ?? [])].sort()).toEqual([firstTag, secondTag].sort());
    expect(await entries.get(second.id)).toBeNull();
    expect(await entries.get(first.id)).toMatchObject({ id: first.id });

    const overlapping = await entries.create(
      entryInput({
        taskId,
        description: "Overlap A",
        startedAt: "2030-03-02T10:00:00Z",
        endedAt: "2030-03-02T11:00:00Z",
      }),
    );
    const overlappingSecond = await entries.create(
      entryInput({
        taskId,
        description: "Overlap B",
        startedAt: "2030-03-02T10:30:00Z",
        endedAt: "2030-03-02T11:30:00Z",
      }),
    );
    const overlapped = await entries.merge([overlapping.id, overlappingSecond.id], {
      description: "Patched",
    });
    expect(overlapped.description).toBe("Patched");
    expect(overlapped.durationSeconds).toBe(5400n);

    const third = await entries.create(
      entryInput({
        taskId,
        description: "Third",
        startedAt: "2030-03-03T08:00:00Z",
        endedAt: "2030-03-03T09:00:00Z",
      }),
    );
    const fourth = await entries.create(
      entryInput({
        taskId,
        description: "Fourth",
        startedAt: "2030-03-03T09:00:00Z",
        endedAt: "2030-03-03T10:00:00Z",
      }),
    );
    const fifth = await entries.create(
      entryInput({
        taskId,
        description: "Fifth",
        startedAt: "2030-03-03T10:00:00Z",
        endedAt: "2030-03-03T11:00:00Z",
      }),
    );
    const multi = await entries.merge([fifth.id, third.id, fourth.id]);
    expect(multi.description).toBe("Third / Fourth / Fifth");
    expect(multi.durationSeconds).toBe(10_800n);

    const gapFirst = await entries.create(
      entryInput({
        taskId,
        startedAt: "2030-03-04T08:00:00Z",
        endedAt: "2030-03-04T09:00:00Z",
      }),
    );
    const gapSecond = await entries.create(
      entryInput({
        taskId,
        startedAt: "2030-03-04T10:00:00Z",
        endedAt: "2030-03-04T11:00:00Z",
      }),
    );
    await expect(entries.merge([gapFirst.id, gapSecond.id])).rejects.toBeInstanceOf(
      EntryMergeError,
    );
    const mismatch = await entries.create(
      entryInput({
        taskId,
        billable: false,
        startedAt: "2030-03-04T12:00:00Z",
        endedAt: "2030-03-04T13:00:00Z",
      }),
    );
    const mismatchBase = await entries.create(
      entryInput({
        taskId,
        startedAt: "2030-03-04T13:00:00Z",
        endedAt: "2030-03-04T14:00:00Z",
      }),
    );
    await expect(entries.merge([mismatch.id, mismatchBase.id])).rejects.toBeInstanceOf(
      EntryMergeError,
    );

    const running = await entries.create(
      entryInput({ startedAt: "2030-03-05T08:00:00Z", endedAt: null }),
    );
    await expect(entries.merge([running.id, gapFirst.id])).rejects.toBeInstanceOf(
      ConstraintViolationError,
    );
    await entries.delete(running.id);
    await expect(entries.merge([gapFirst.id, gapFirst.id])).rejects.toThrow(/distinct/);
    await expect(entries.merge([randomUUID(), gapFirst.id])).rejects.toBeInstanceOf(NotFoundError);
  });

  it("finds entries overlapping a range, excluding the given id and including running entries", async () => {
    const entries = repository();
    const before = await entries.create(
      entryInput({
        startedAt: "2030-04-01T08:00:00Z",
        endedAt: "2030-04-01T09:00:00Z",
      }),
    );
    const touching = await entries.create(
      entryInput({
        startedAt: "2030-04-01T09:00:00Z",
        endedAt: "2030-04-01T10:00:00Z",
      }),
    );
    const spanning = await entries.create(
      entryInput({
        startedAt: "2030-04-01T09:15:00Z",
        endedAt: "2030-04-01T09:45:00Z",
      }),
    );
    const running = await entries.create(
      entryInput({
        startedAt: "2030-04-01T09:30:00Z",
        endedAt: null,
      }),
    );

    const found = await entries.findOverlaps({
      from: "2030-04-01T09:00:00Z",
      to: "2030-04-01T09:40:00Z",
    });
    expect(found.map((item) => item.id)).toEqual([touching.id, spanning.id, running.id]);
    expect(found.some((item) => item.id === before.id)).toBe(false);

    const excluded = await entries.findOverlaps({
      from: "2030-04-01T09:00:00Z",
      to: "2030-04-01T09:40:00Z",
      excludeId: spanning.id,
    });
    expect(excluded.map((item) => item.id)).toEqual([touching.id, running.id]);
    await expect(
      entries.findOverlaps({ from: "2030-04-01T10:00:00Z", to: "2030-04-01T09:00:00Z" }),
    ).rejects.toThrow(/from must not be after to/);
    await entries.delete(running.id);
  });

  it("lists billable entries for a client and local period", async () => {
    const entries = repository();
    const listClientId = await createClient(database, context.workspaceId);
    const listProjectId = await createProject(database, context.workspaceId, listClientId);
    const listTaskId = await createTask(database, context.workspaceId, listProjectId);
    const archivedProjectId = await createProject(database, context.workspaceId, listClientId);
    const otherClientId = await createClient(database, context.workspaceId);
    const otherClientProjectId = await createProject(database, context.workspaceId, otherClientId);
    const billableTask = await entries.create(
      entryInput({
        projectId: listProjectId,
        taskId: listTaskId,
        description: "Cross midnight",
        startedAt: "2031-06-01T22:30:00Z",
        endedAt: "2031-06-01T23:30:00Z",
      }),
    );
    await entries.create(
      entryInput({
        projectId: listProjectId,
        description: "Not billable",
        billable: false,
        startedAt: "2031-06-02T08:00:00Z",
        endedAt: "2031-06-02T09:00:00Z",
      }),
    );
    const deleted = await entries.create(
      entryInput({
        projectId: listProjectId,
        description: "Deleted",
        startedAt: "2031-06-02T10:00:00Z",
        endedAt: "2031-06-02T11:00:00Z",
      }),
    );
    await entries.delete(deleted.id);
    await entries.create(
      entryInput({
        projectId: listProjectId,
        description: "Running",
        startedAt: "2031-06-02T12:00:00Z",
        endedAt: null,
      }),
    );
    await entries.create(
      entryInput({
        projectId: archivedProjectId,
        description: "Archived project",
        startedAt: "2031-06-02T13:00:00Z",
        endedAt: "2031-06-02T14:00:00Z",
      }),
    );
    await database.sql`update projects set archived_at = now() where id = ${archivedProjectId}`;
    await entries.create(
      entryInput({
        projectId: otherClientProjectId,
        description: "Other client",
        startedAt: "2031-06-02T15:00:00Z",
        endedAt: "2031-06-02T16:00:00Z",
      }),
    );

    const local = await entries.listBillable({
      clientId: listClientId,
      periodFrom: "2031-06-02",
      periodTo: "2031-06-02",
      timeZone: "Europe/Rome",
    });
    expect(local).toHaveLength(1);
    expect(local[0]).toMatchObject({
      id: billableTask.id,
      projectId: listProjectId,
      taskId: listTaskId,
      description: "Cross midnight",
      start: "2031-06-01T22:30:00.000Z",
      end: "2031-06-01T23:30:00.000Z",
    });
    expect(typeof local[0]?.taskName).toBe("string");

    const utc = await entries.listBillable({
      clientId: listClientId,
      periodFrom: "2031-06-02",
      periodTo: "2031-06-02",
      timeZone: "UTC",
    });
    expect(utc).toEqual([]);
    const utcFirst = await entries.listBillable({
      clientId: listClientId,
      periodFrom: "2031-06-01",
      periodTo: "2031-06-01",
      timeZone: "UTC",
    });
    expect(utcFirst.map((item) => item.id)).toEqual([billableTask.id]);

    await expect(
      entries.listBillable({
        clientId: listClientId,
        periodFrom: "2031-06-02",
        periodTo: "2031-06-01",
        timeZone: "Europe/Rome",
      }),
    ).rejects.toThrow(/periodFrom must not be after periodTo/);
    await expect(
      entries.listBillable({
        clientId: listClientId,
        periodFrom: "2031-06-01",
        periodTo: "2031-06-02",
        timeZone: "Mars/Olympus",
      }),
    ).rejects.toBeInstanceOf(InvalidTimeZoneError);
    await database.sql`update projects set archived_at = null where id = ${archivedProjectId}`;
    const runningRows = await database.sql<{ id: string }[]>`
      select id from time_entries where workspace_id = ${context.workspaceId} and ended_at is null and deleted_at is null
    `;
    for (const row of runningRows) await entries.delete(row.id);
  });

  it("rejects archived references, cross-workspace references and invalid updates", async () => {
    const entries = repository();
    const archiveClientId = await createClient(database, context.workspaceId);
    const archiveProjectId = await createProject(database, context.workspaceId, archiveClientId);
    const archiveTaskId = await createTask(database, context.workspaceId, archiveProjectId);
    const archivedTagId = await createTag();
    const foreignTagId = await createTag(secondContext.workspaceId);
    await database.sql`update projects set archived_at = now() where id = ${archiveProjectId}`;
    await database.sql`update tasks set archived_at = now() where id = ${archiveTaskId}`;
    await database.sql`update tags set archived_at = now() where id = ${archivedTagId}`;

    await expect(
      entries.create(entryInput({ projectId: archiveProjectId })),
    ).rejects.toBeInstanceOf(ReferencedRowError);
    const activeProjectId = await createProject(database, context.workspaceId, archiveClientId);
    await expect(
      entries.create(entryInput({ projectId: activeProjectId, taskId: archiveTaskId })),
    ).rejects.toBeInstanceOf(ReferencedRowError);
    await expect(entries.create(entryInput({ tagIds: [archivedTagId] }))).rejects.toBeInstanceOf(
      ReferencedRowError,
    );
    await expect(entries.create(entryInput({ tagIds: [foreignTagId] }))).rejects.toBeInstanceOf(
      ReferencedRowError,
    );
    await expect(entries.create(entryInput({ projectId: secondProjectId }))).rejects.toBeInstanceOf(
      ReferencedRowError,
    );

    const activeTaskId = await createTask(database, context.workspaceId, activeProjectId);
    const created = await entries.create(
      entryInput({ projectId: activeProjectId, taskId: activeTaskId }),
    );
    await expect(
      entries.update(created.id, { projectId: archiveProjectId }),
    ).rejects.toBeInstanceOf(ReferencedRowError);
    await expect(entries.update(created.id, { taskId: archiveTaskId })).rejects.toBeInstanceOf(
      ReferencedRowError,
    );
    await expect(entries.update(created.id, { tagIds: [archivedTagId] })).rejects.toBeInstanceOf(
      ReferencedRowError,
    );
    await expect(entries.update(created.id, { projectId, taskId })).resolves.toMatchObject({
      projectId,
      taskId,
    });
  });

  it("scopes listings, overlaps and billable queries to the workspace", async () => {
    const secondRepository = repository(secondContext);
    const foreign = await secondRepository.create(
      entryInput({
        userId: secondContext.userId,
        projectId: secondProjectId,
        description: `Foreign range ${randomUUID()}`,
        startedAt: "2040-01-01T08:00:00Z",
        endedAt: "2040-01-01T09:00:00Z",
      }),
    );
    const first = repository();
    expect(
      (
        await first.list({
          from: "2040-01-01T00:00:00Z",
          to: "2040-01-02T00:00:00Z",
        })
      ).items.some((item) => item.id === foreign.id),
    ).toBe(false);
    expect(
      (
        await first.findOverlaps({
          from: "2040-01-01T08:30:00Z",
          to: "2040-01-01T08:45:00Z",
        })
      ).some((item) => item.id === foreign.id),
    ).toBe(false);
    expect(
      await first.listBillable({
        clientId: secondClientId,
        periodFrom: "2040-01-01",
        periodTo: "2040-01-01",
        timeZone: "UTC",
      }),
    ).toEqual([]);
  });

  it("maps write conflicts and rejects a second running timer on create", async () => {
    const session = await freshSession();
    const entries = repository(session.ctx);
    const first = await entries.create(
      entryInput({
        userId: session.userId,
        projectId: null,
        startedAt: "2026-05-01T08:00:00Z",
        endedAt: null,
      }),
    );
    await expect(
      entries.create(
        entryInput({
          userId: session.userId,
          projectId: null,
          startedAt: "2026-05-01T08:05:00Z",
          endedAt: null,
        }),
      ),
    ).rejects.toBeInstanceOf(ConflictError);
    await entries.delete(first.id);
  });
});
