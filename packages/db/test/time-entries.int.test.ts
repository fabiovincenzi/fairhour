import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { forWorkspace } from "../src/repositories/base.ts";
import type { New, WorkspaceContext } from "../src/repositories/context.ts";
import { ConflictError, NotFoundError } from "../src/repositories/errors.ts";
import { TimeEntriesRepository, type TimeEntry } from "../src/repositories/time-entries.ts";
import { createTestDatabase, type TestDatabase } from "./harness.ts";
import { describeTenantIsolation } from "./tenant-isolation.ts";

interface IdRow {
  id: string;
}

let database: TestDatabase;
let firstContext: WorkspaceContext;
let secondContext: WorkspaceContext;

function entriesIn(ctx: WorkspaceContext): TimeEntriesRepository {
  return forWorkspace(database.db, ctx).repository(TimeEntriesRepository);
}

async function createUser(label: string): Promise<string> {
  const id = randomUUID();
  await database.sql`
    insert into users (id, name, email)
    values (${id}, ${label}, ${`${id}@example.com`})
  `;
  return id;
}

async function createWorkspaceContext(
  label: string,
  userId: string,
  role: WorkspaceContext["role"] = "owner",
): Promise<WorkspaceContext> {
  const slug = `${label}-${randomUUID().slice(0, 8)}`.toLowerCase();
  const [workspace] = await database.sql<IdRow[]>`
    insert into workspaces (name, slug) values (${slug}, ${slug}) returning id
  `;
  if (workspace === undefined) throw new Error("workspace insert returned no row");

  const [membership] = await database.sql<IdRow[]>`
    insert into memberships (workspace_id, user_id, role)
    values (${workspace.id}, ${userId}, ${role})
    returning id
  `;
  if (membership === undefined) throw new Error("membership insert returned no row");

  return {
    workspaceId: workspace.id,
    userId,
    membershipId: membership.id,
    role,
  };
}

async function createClient(workspaceId: string, name = `Client ${randomUUID()}`): Promise<string> {
  const [row] = await database.sql<IdRow[]>`
    insert into clients (workspace_id, name, country, currency)
    values (${workspaceId}, ${name}, 'IT', 'EUR')
    returning id
  `;
  if (row === undefined) throw new Error("client insert returned no row");
  return row.id;
}

async function createProject(
  workspaceId: string,
  clientId: string,
  name = `Project ${randomUUID()}`,
): Promise<string> {
  const [row] = await database.sql<IdRow[]>`
    insert into projects (workspace_id, client_id, name, currency)
    values (${workspaceId}, ${clientId}, ${name}, 'EUR')
    returning id
  `;
  if (row === undefined) throw new Error("project insert returned no row");
  return row.id;
}

async function createTask(
  workspaceId: string,
  projectId: string,
  name = `Task ${randomUUID()}`,
): Promise<string> {
  const [row] = await database.sql<IdRow[]>`
    insert into tasks (workspace_id, project_id, name)
    values (${workspaceId}, ${projectId}, ${name})
    returning id
  `;
  if (row === undefined) throw new Error("task insert returned no row");
  return row.id;
}

async function createTag(workspaceId: string, name = `Tag ${randomUUID()}`): Promise<string> {
  const [row] = await database.sql<IdRow[]>`
    insert into tags (workspace_id, name)
    values (${workspaceId}, ${name})
    returning id
  `;
  if (row === undefined) throw new Error("tag insert returned no row");
  return row.id;
}

type EntryInput = New<TimeEntry> & { readonly tagIds?: readonly string[] };

function entryInput(userId: string, overrides: Partial<EntryInput> = {}): EntryInput {
  return {
    userId,
    projectId: null,
    taskId: null,
    description: "Work",
    startedAt: "2026-01-15T09:00:00Z",
    endedAt: "2026-01-15T10:00:00Z",
    durationSeconds: 3600n,
    billable: true,
    source: "web",
    ...overrides,
  };
}

async function countRunning(userId: string): Promise<number> {
  const [row] = await database.sql<{ count: number }[]>`
    select count(*)::int as count
    from time_entries
    where user_id = ${userId} and ended_at is null and deleted_at is null
  `;
  return row?.count ?? 0;
}

beforeAll(async () => {
  database = await createTestDatabase();

  const userId = await createUser("Timer User");
  firstContext = await createWorkspaceContext("time-a", userId);
  secondContext = await createWorkspaceContext("time-b", userId);
});

afterAll(async () => {
  await database.drop();
});

describeTenantIsolation<TimeEntry>({
  name: "time entries",
  setup: async () => {
    const secondRepository = entriesIn(secondContext);
    const foreign = await secondRepository.create(
      entryInput(secondContext.userId, { description: "foreign entry" }),
    );
    const firstRepository = entriesIn(firstContext);

    return {
      foreignId: foreign.id,
      get: (id: string) => firstRepository.get(id),
      update: (id: string) => firstRepository.update(id, { description: "stolen" }),
      remove: (id: string) => firstRepository.delete(id),
      readForeign: () => secondRepository.get(foreign.id),
    };
  },
});

describe("time entries: manual entries and listing", () => {
  it("creates, reads, edits, soft-deletes and restores a manual entry", async () => {
    const user = await createUser("CRUD User");
    const ctx = await createWorkspaceContext("crud", user);
    const repository = entriesIn(ctx);
    const tag = await createTag(ctx.workspaceId);

    const created = await repository.create(
      entryInput(user, {
        description: "Manual work",
        startedAt: "2026-02-01T09:00:00Z",
        endedAt: "2026-02-01T11:30:00Z",
        tagIds: [tag],
      }),
    );
    expect(created).toMatchObject({
      description: "Manual work",
      startedAt: "2026-02-01T09:00:00.000Z",
      endedAt: "2026-02-01T11:30:00.000Z",
      durationSeconds: 9000n,
      deletedAt: null,
    });
    expect(await repository.get(created.id)).toMatchObject({ id: created.id });

    const updated = await repository.update(created.id, {
      description: "Edited",
      endedAt: "2026-02-01T12:00:00Z",
    });
    expect(updated.description).toBe("Edited");
    expect(updated.durationSeconds).toBe(10_800n);

    await repository.delete(created.id);
    expect(await repository.get(created.id)).toBeNull();
    await expect(repository.delete(created.id)).rejects.toBeInstanceOf(NotFoundError);

    const restored = await repository.restore(created.id);
    expect(restored.deletedAt).toBeNull();
    expect(await repository.get(created.id)).not.toBeNull();
  });

  it("filters by range, project, client, tag, billable flag and cursor", async () => {
    const user = await createUser("List User");
    const ctx = await createWorkspaceContext("list", user);
    const repository = entriesIn(ctx);
    const firstClient = await createClient(ctx.workspaceId);
    const secondClient = await createClient(ctx.workspaceId);
    const firstProject = await createProject(ctx.workspaceId, firstClient);
    const secondProject = await createProject(ctx.workspaceId, secondClient);
    const firstTag = await createTag(ctx.workspaceId);

    const first = await repository.create(
      entryInput(user, {
        projectId: firstProject,
        description: "First",
        startedAt: "2026-01-15T09:00:00Z",
        endedAt: "2026-01-15T10:00:00Z",
        tagIds: [firstTag],
      }),
    );
    const second = await repository.create(
      entryInput(user, {
        projectId: firstProject,
        description: "Second",
        startedAt: "2026-01-15T11:00:00Z",
        endedAt: "2026-01-15T12:00:00Z",
        billable: false,
      }),
    );
    const third = await repository.create(
      entryInput(user, {
        projectId: secondProject,
        description: "Third",
        startedAt: "2026-01-15T13:00:00Z",
        endedAt: "2026-01-15T14:00:00Z",
      }),
    );

    expect((await repository.list()).items.map((entry) => entry.id)).toEqual([
      third.id,
      second.id,
      first.id,
    ]);

    expect(
      (
        await repository.list({
          from: "2026-01-15T10:30:00Z",
          to: "2026-01-15T12:30:00Z",
        })
      ).items.map((entry) => entry.id),
    ).toEqual([second.id]);

    expect((await repository.list({ projectId: firstProject })).items).toHaveLength(2);
    expect((await repository.list({ clientId: secondClient })).items.map((e) => e.id)).toEqual([
      third.id,
    ]);
    expect((await repository.list({ tagIds: [firstTag] })).items.map((e) => e.id)).toEqual([
      first.id,
    ]);
    expect((await repository.list({ tagIds: [] })).items).toHaveLength(0);
    expect((await repository.list({ billable: false })).items.map((e) => e.id)).toEqual([
      second.id,
    ]);

    const firstPage = await repository.list({ limit: 1 });
    expect(firstPage.items.map((entry) => entry.id)).toEqual([third.id]);
    expect(firstPage.nextCursor).not.toBeNull();
    const secondPage = await repository.list({
      limit: 1,
      ...(firstPage.nextCursor === null ? {} : { cursor: firstPage.nextCursor }),
    });
    expect(secondPage.items.map((entry) => entry.id)).toEqual([second.id]);
  });
});

describe("time entries: running timer", () => {
  it("start stops the running entry and stop measures the duration", async () => {
    const user = await createUser("Single Timer User");
    const ctx = await createWorkspaceContext("timer-one", user);
    const repository = entriesIn(ctx);
    const tag = await createTag(ctx.workspaceId);

    const first = await repository.start({
      startedAt: "2026-03-02T08:00:00Z",
      description: "First task",
      tagIds: [tag],
    });
    expect(first.endedAt).toBeNull();
    expect(first.durationSeconds).toBe(0n);
    expect(await repository.current()).toMatchObject({ id: first.id });

    const second = await repository.start({ startedAt: "2026-03-02T09:00:00Z" });
    const stoppedFirst = await repository.get(first.id);
    expect(stoppedFirst?.endedAt).toBe("2026-03-02T09:00:00.000Z");
    expect(stoppedFirst?.durationSeconds).toBe(3600n);
    expect(await repository.current()).toMatchObject({ id: second.id });

    const stopped = await repository.stop({ endedAt: "2026-03-02T10:30:00Z" });
    expect(stopped.id).toBe(second.id);
    expect(stopped.durationSeconds).toBe(5400n);
    expect(await repository.current()).toBeNull();

    await expect(repository.stop({ endedAt: "2026-03-02T11:00:00Z" })).rejects.toBeInstanceOf(
      ConflictError,
    );
  });

  it("stops a timer running in another workspace of the same user", async () => {
    const user = await createUser("Cross Workspace Timer User");
    const first = await createWorkspaceContext("timer-first", user);
    const second = await createWorkspaceContext("timer-second", user);
    const firstRepository = entriesIn(first);
    const secondRepository = entriesIn(second);

    const running = await firstRepository.start({ startedAt: "2026-03-03T08:00:00Z" });
    const next = await secondRepository.start({ startedAt: "2026-03-03T09:00:00Z" });

    expect((await firstRepository.get(running.id))?.durationSeconds).toBe(3600n);
    expect(await secondRepository.current()).toMatchObject({
      id: next.id,
      workspaceId: second.workspaceId,
    });
    expect(await countRunning(user)).toBe(1);

    const stopped = await firstRepository.stop({ endedAt: "2026-03-03T10:00:00Z" });
    expect(stopped.id).toBe(next.id);
    expect(stopped.durationSeconds).toBe(3600n);
    expect(await secondRepository.current()).toBeNull();
  });

  it("leaves exactly one running timer under concurrent starts", async () => {
    const user = await createUser("Concurrent Timer User");
    const first = await createWorkspaceContext("concurrent-a", user);
    const second = await createWorkspaceContext("concurrent-b", user);
    const firstRepository = entriesIn(first);
    const secondRepository = entriesIn(second);

    const results = await Promise.all([
      firstRepository.start({ startedAt: "2026-03-04T08:00:00Z" }),
      secondRepository.start({ startedAt: "2026-03-04T08:00:00Z" }),
    ]);

    expect(results).toHaveLength(2);
    expect(await countRunning(user)).toBe(1);
    expect(await firstRepository.current()).not.toBeNull();
    expect(await secondRepository.current()).not.toBeNull();
    expect(await firstRepository.current()).toEqual(await secondRepository.current());

    const [row] = await database.sql<{ count: number }[]>`
      select count(*)::int as count from time_entries where user_id = ${user}
    `;
    expect(row?.count).toBe(2);
  });
});

describe("time entries: split, merge and overlaps", () => {
  it("splits a stopped entry at an instant and keeps its tags on both parts", async () => {
    const user = await createUser("Split User");
    const ctx = await createWorkspaceContext("split", user);
    const repository = entriesIn(ctx);
    const tag = await createTag(ctx.workspaceId);

    const entry = await repository.create(
      entryInput(user, {
        description: "Long task",
        startedAt: "2026-04-01T10:00:00Z",
        endedAt: "2026-04-01T12:00:00Z",
        tagIds: [tag],
      }),
    );

    const [first, second] = await repository.split(entry.id, "2026-04-01T11:00:00Z");
    expect(first).toMatchObject({
      id: entry.id,
      startedAt: "2026-04-01T10:00:00.000Z",
      endedAt: "2026-04-01T11:00:00.000Z",
      durationSeconds: 3600n,
    });
    expect(second).toMatchObject({
      startedAt: "2026-04-01T11:00:00.000Z",
      endedAt: "2026-04-01T12:00:00.000Z",
      durationSeconds: 3600n,
      description: "Long task",
    });
    expect((await repository.list({ tagIds: [tag] })).items).toHaveLength(2);
  });

  it("merges touching entries, joining descriptions and tags and hiding the second row", async () => {
    const user = await createUser("Merge User");
    const ctx = await createWorkspaceContext("merge", user);
    const repository = entriesIn(ctx);
    const client = await createClient(ctx.workspaceId);
    const project = await createProject(ctx.workspaceId, client);
    const task = await createTask(ctx.workspaceId, project);
    const firstTag = await createTag(ctx.workspaceId);
    const secondTag = await createTag(ctx.workspaceId);

    const first = await repository.create(
      entryInput(user, {
        projectId: project,
        taskId: task,
        description: "First",
        startedAt: "2026-04-02T09:00:00Z",
        endedAt: "2026-04-02T10:00:00Z",
        tagIds: [firstTag],
      }),
    );
    const second = await repository.create(
      entryInput(user, {
        projectId: project,
        taskId: task,
        description: "Second",
        startedAt: "2026-04-02T10:00:00Z",
        endedAt: "2026-04-02T11:00:00Z",
        tagIds: [secondTag],
      }),
    );

    const merged = await repository.merge([second.id, first.id]);
    expect(merged).toMatchObject({
      id: first.id,
      description: "First / Second",
      startedAt: "2026-04-02T09:00:00.000Z",
      endedAt: "2026-04-02T11:00:00.000Z",
      durationSeconds: 7200n,
    });
    expect(await repository.get(second.id)).toBeNull();
    expect((await repository.list({ tagIds: [firstTag] })).items.map((e) => e.id)).toEqual([
      first.id,
    ]);
    expect((await repository.list({ tagIds: [secondTag] })).items.map((e) => e.id)).toEqual([
      first.id,
    ]);
  });

  it("finds entries overlapping a range and excludes the requested id", async () => {
    const user = await createUser("Overlap User");
    const ctx = await createWorkspaceContext("overlap", user);
    const repository = entriesIn(ctx);

    const first = await repository.create(
      entryInput(user, {
        startedAt: "2026-04-03T09:00:00Z",
        endedAt: "2026-04-03T10:00:00Z",
      }),
    );
    const second = await repository.create(
      entryInput(user, {
        startedAt: "2026-04-03T09:30:00Z",
        endedAt: "2026-04-03T10:30:00Z",
      }),
    );
    await repository.create(
      entryInput(user, {
        startedAt: "2026-04-03T11:00:00Z",
        endedAt: "2026-04-03T12:00:00Z",
      }),
    );

    const overlapping = await repository.findOverlaps({
      from: "2026-04-03T09:45:00Z",
      to: "2026-04-03T10:15:00Z",
    });
    expect(overlapping.map((entry) => entry.id)).toEqual([first.id, second.id]);

    const excluded = await repository.findOverlaps({
      from: "2026-04-03T09:45:00Z",
      to: "2026-04-03T10:15:00Z",
      excludeId: first.id,
    });
    expect(excluded.map((entry) => entry.id)).toEqual([second.id]);
  });
});

describe("time entries: billable listing", () => {
  it("returns billable client entries for a local-date period in the user's time zone", async () => {
    const user = await createUser("Billable User");
    const ctx = await createWorkspaceContext("billable", user);
    const repository = entriesIn(ctx);
    const client = await createClient(ctx.workspaceId);
    const otherClient = await createClient(ctx.workspaceId);
    const project = await createProject(ctx.workspaceId, client);
    const otherProject = await createProject(ctx.workspaceId, otherClient);
    const task = await createTask(ctx.workspaceId, project, "Design");

    const first = await repository.create(
      entryInput(user, {
        projectId: project,
        startedAt: "2026-03-28T23:30:00Z",
        endedAt: "2026-03-29T00:30:00Z",
      }),
    );
    const second = await repository.create(
      entryInput(user, {
        projectId: project,
        taskId: task,
        startedAt: "2026-03-29T21:30:00Z",
        endedAt: "2026-03-29T22:30:00Z",
      }),
    );
    await repository.create(
      entryInput(user, {
        projectId: project,
        startedAt: "2026-03-29T22:30:00Z",
        endedAt: "2026-03-29T23:30:00Z",
      }),
    );
    await repository.create(
      entryInput(user, {
        projectId: otherProject,
        startedAt: "2026-03-29T09:00:00Z",
        endedAt: "2026-03-29T10:00:00Z",
      }),
    );
    await repository.create(
      entryInput(user, {
        projectId: project,
        billable: false,
        startedAt: "2026-03-29T10:00:00Z",
        endedAt: "2026-03-29T11:00:00Z",
      }),
    );
    await repository.start({ startedAt: "2026-03-29T12:00:00Z", projectId: project });

    const billable = await repository.listBillable({
      clientId: client,
      periodFrom: "2026-03-29",
      periodTo: "2026-03-29",
      timeZone: "Europe/Rome",
    });

    expect(billable.map((entry) => entry.id)).toEqual([first.id, second.id]);
    expect(billable[1]).toMatchObject({ taskId: task, taskName: "Design" });
  });
});
