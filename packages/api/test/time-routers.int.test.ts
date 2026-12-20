import { randomUUID } from "node:crypto";
import { createTestDatabase, type TestDatabase } from "@fairhour/db/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Context, WorkspaceRole } from "../src/context.ts";
import { createLogger } from "../src/logger.ts";
import { createCaller } from "../src/routers/index.ts";

const logger = createLogger({ level: "silent" });

let database: TestDatabase;

interface IdRow {
  id: string;
}

interface Account {
  readonly userId: string;
  readonly workspaceId: string;
  readonly context: Context;
}

interface WorkspaceFixtures {
  readonly clientId: string;
  readonly projectId: string;
  readonly taskId: string;
}

let ownerA: Account;
let memberA: Account;
let viewerA: Account;
let ownerB: Account;
let fixturesA: WorkspaceFixtures;
let fixturesB: WorkspaceFixtures;

async function createUser(label: string, timeZone = "UTC"): Promise<string> {
  const id = randomUUID();
  await database.sql`
    insert into users (id, name, email, time_zone)
    values (${id}, ${`${label} User`}, ${`${id}@example.com`}, ${timeZone})
  `;
  return id;
}

async function createWorkspace(label: string): Promise<string> {
  const slug = `${label}-${randomUUID().slice(0, 8)}`.toLowerCase();
  const [row] = await database.sql<IdRow[]>`
    insert into workspaces (name, slug) values (${slug}, ${slug}) returning id
  `;
  if (row === undefined) throw new Error("workspace insert returned no row");
  return row.id;
}

async function createMembership(
  workspaceId: string,
  userId: string,
  role: WorkspaceRole,
): Promise<string> {
  const [row] = await database.sql<IdRow[]>`
    insert into memberships (workspace_id, user_id, role)
    values (${workspaceId}, ${userId}, ${role})
    returning id
  `;
  if (row === undefined) throw new Error("membership insert returned no row");
  return row.id;
}

async function createAccount(
  workspaceId: string,
  role: WorkspaceRole,
  label: string,
  timeZone = "UTC",
): Promise<Account> {
  const userId = await createUser(label, timeZone);
  const membershipId = await createMembership(workspaceId, userId, role);
  return {
    userId,
    workspaceId,
    context: {
      session: {
        id: `session-${membershipId}`,
        userId,
        expiresAt: new Date("2027-01-01T00:00:00.000Z"),
      },
      workspace: { id: workspaceId, membershipId, role },
      logger,
      db: database.db,
    },
  };
}

async function createClient(workspaceId: string): Promise<string> {
  const [row] = await database.sql<IdRow[]>`
    insert into clients (workspace_id, name, country, currency)
    values (${workspaceId}, ${`Client ${randomUUID()}`}, 'IT', 'EUR')
    returning id
  `;
  if (row === undefined) throw new Error("client insert returned no row");
  return row.id;
}

async function createProject(workspaceId: string, clientId: string): Promise<string> {
  const [row] = await database.sql<IdRow[]>`
    insert into projects (workspace_id, client_id, name, currency)
    values (${workspaceId}, ${clientId}, ${`Project ${randomUUID()}`}, 'EUR')
    returning id
  `;
  if (row === undefined) throw new Error("project insert returned no row");
  return row.id;
}

async function createTask(workspaceId: string, projectId: string): Promise<string> {
  const [row] = await database.sql<IdRow[]>`
    insert into tasks (workspace_id, project_id, name)
    values (${workspaceId}, ${projectId}, ${`Task ${randomUUID()}`})
    returning id
  `;
  if (row === undefined) throw new Error("task insert returned no row");
  return row.id;
}

async function createTag(workspaceId: string): Promise<string> {
  const [row] = await database.sql<IdRow[]>`
    insert into tags (workspace_id, name)
    values (${workspaceId}, ${`Tag ${randomUUID()}`})
    returning id
  `;
  if (row === undefined) throw new Error("tag insert returned no row");
  return row.id;
}

async function createFixtures(workspaceId: string): Promise<WorkspaceFixtures> {
  const clientId = await createClient(workspaceId);
  const projectId = await createProject(workspaceId, clientId);
  const taskId = await createTask(workspaceId, projectId);
  return { clientId, projectId, taskId };
}

function callerFor(account: Account) {
  return createCaller(account.context);
}

beforeAll(async () => {
  database = await createTestDatabase();

  const workspaceA = await createWorkspace("time-a");
  const workspaceB = await createWorkspace("time-b");

  ownerA = await createAccount(workspaceA, "owner", "owner-a");
  memberA = await createAccount(workspaceA, "member", "member-a");
  viewerA = await createAccount(workspaceA, "viewer", "viewer-a");
  ownerB = await createAccount(workspaceB, "owner", "owner-b");

  fixturesA = await createFixtures(workspaceA);
  fixturesB = await createFixtures(workspaceB);
});

afterAll(async () => {
  await database.drop();
});

describe("entries router", () => {
  it("creates, reads, lists, updates and deletes entries with overlap warnings", async () => {
    const caller = callerFor(ownerA);
    const tagId = await createTag(ownerA.workspaceId);
    const description = `Entry ${randomUUID()}`;

    const first = await caller.entries.create({
      projectId: fixturesA.projectId,
      taskId: fixturesA.taskId,
      description,
      startedAt: "2030-01-10T09:00:00Z",
      endedAt: "2030-01-10T10:00:00Z",
      billable: true,
      source: "web",
      tagIds: [tagId],
    });
    expect(first.warnings).toEqual([]);
    expect(first.entry).toMatchObject({
      workspaceId: ownerA.workspaceId,
      userId: ownerA.userId,
      projectId: fixturesA.projectId,
      taskId: fixturesA.taskId,
      description,
      durationSeconds: "3600",
      billable: true,
      source: "web",
      tagIds: [tagId],
      deletedAt: null,
    });

    await expect(caller.entries.get({ id: first.entry.id })).resolves.toEqual(first.entry);

    const listed = await caller.entries.list({ from: "2030-01-10", to: "2030-01-10" });
    expect(listed.items.map((row) => row.id)).toContain(first.entry.id);
    expect(listed.warnings).toEqual([]);

    const overlapping = await caller.entries.create({
      projectId: fixturesA.projectId,
      description: `Overlap ${randomUUID()}`,
      startedAt: "2030-01-10T09:30:00Z",
      endedAt: "2030-01-10T10:30:00Z",
    });
    expect(overlapping.warnings).toEqual([
      {
        code: "overlap",
        firstEntryId: first.entry.id,
        secondEntryId: overlapping.entry.id,
        overlapSeconds: "1800",
      },
    ]);

    const listedOverlap = await caller.entries.list({
      from: "2030-01-10",
      to: "2030-01-10",
      projectId: fixturesA.projectId,
    });
    expect(listedOverlap.warnings).toContainEqual({
      code: "overlap",
      firstEntryId: first.entry.id,
      secondEntryId: overlapping.entry.id,
      overlapSeconds: "1800",
    });

    const updated = await caller.entries.update({
      id: overlapping.entry.id,
      startedAt: "2030-01-10T11:00:00Z",
      endedAt: "2030-01-10T12:00:00Z",
      description: "Moved",
    });
    expect(updated.entry).toMatchObject({ description: "Moved", durationSeconds: "3600" });
    expect(updated.warnings).toEqual([]);

    const bulk = await caller.entries.bulkUpdate({
      ids: [first.entry.id, overlapping.entry.id],
      billable: false,
    });
    expect(bulk.entries.map((row) => row.id)).toEqual([first.entry.id, overlapping.entry.id]);
    expect(bulk.entries.every((row) => !row.billable)).toBe(true);
    expect(bulk.warnings).toEqual([]);

    const split = await caller.entries.split({ id: first.entry.id, at: "2030-01-10T09:30:00Z" });
    expect(split.entries[0]).toMatchObject({
      id: first.entry.id,
      startedAt: "2030-01-10T09:00:00.000Z",
      endedAt: "2030-01-10T09:30:00.000Z",
      durationSeconds: "1800",
      tagIds: [tagId],
    });
    expect(split.entries[1]).toMatchObject({
      startedAt: "2030-01-10T09:30:00.000Z",
      endedAt: "2030-01-10T10:00:00.000Z",
      durationSeconds: "1800",
      tagIds: [tagId],
    });
    expect(split.warnings).toEqual([]);

    const merged = await caller.entries.merge({
      ids: [split.entries[0].id, split.entries[1].id],
      description: "Merged",
    });
    expect(merged.entry).toMatchObject({
      id: first.entry.id,
      startedAt: "2030-01-10T09:00:00.000Z",
      endedAt: "2030-01-10T10:00:00.000Z",
      durationSeconds: "3600",
      description: "Merged",
    });
    expect(merged.warnings).toEqual([]);
    await expect(caller.entries.get({ id: split.entries[1].id })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });

    await caller.entries.delete({ id: first.entry.id });
    await expect(caller.entries.get({ id: first.entry.id })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    const afterDelete = await caller.entries.list({ from: "2030-01-10", to: "2030-01-10" });
    expect(afterDelete.items.map((row) => row.id)).not.toContain(first.entry.id);
  });

  it("rejects invalid entries and invalid date ranges", async () => {
    const caller = callerFor(ownerA);
    await expect(
      caller.entries.create({
        projectId: null,
        taskId: fixturesA.taskId,
        startedAt: "2030-01-10T09:00:00Z",
        endedAt: "2030-01-10T10:00:00Z",
      }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(
      caller.entries.create({
        startedAt: "2030-01-10T10:00:00Z",
        endedAt: "2030-01-10T09:00:00Z",
      }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(
      caller.entries.list({ from: "2030-01-11", to: "2030-01-10" }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });

  it("lets members manage their own entries, owners manage others and viewers only read", async () => {
    const owner = callerFor(ownerA);
    const member = callerFor(memberA);
    const viewer = callerFor(viewerA);

    const memberEntry = await member.entries.create({
      projectId: fixturesA.projectId,
      startedAt: "2030-02-01T09:00:00Z",
      endedAt: "2030-02-01T10:00:00Z",
      description: "Member entry",
    });
    expect(memberEntry.entry.userId).toBe(memberA.userId);

    await expect(
      viewer.entries.list({ from: "2030-02-01", to: "2030-02-01" }),
    ).resolves.toBeDefined();
    await expect(viewer.entries.get({ id: memberEntry.entry.id })).resolves.toMatchObject({
      id: memberEntry.entry.id,
    });
    await expect(
      viewer.entries.create({
        startedAt: "2030-02-01T11:00:00Z",
        endedAt: "2030-02-01T12:00:00Z",
      }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(
      viewer.entries.update({ id: memberEntry.entry.id, description: "Viewer change" }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(viewer.entries.delete({ id: memberEntry.entry.id })).rejects.toMatchObject({
      code: "FORBIDDEN",
    });

    const ownerEntry = await owner.entries.create({
      projectId: fixturesA.projectId,
      startedAt: "2030-02-02T09:00:00Z",
      endedAt: "2030-02-02T10:00:00Z",
      description: "Owner entry",
    });
    await expect(
      member.entries.update({ id: ownerEntry.entry.id, description: "Stolen" }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(member.entries.delete({ id: ownerEntry.entry.id })).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await expect(
      member.entries.split({ id: ownerEntry.entry.id, at: "2030-02-02T09:30:00Z" }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(
      member.entries.bulkUpdate({ ids: [ownerEntry.entry.id], billable: false }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });

    const managed = await owner.entries.update({
      id: memberEntry.entry.id,
      description: "Managed by owner",
    });
    expect(managed.entry.description).toBe("Managed by owner");
    await member.entries.delete({ id: memberEntry.entry.id });
    await expect(viewer.timer.start({ startedAt: "2030-02-01T09:00:00Z" })).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
  });

  it("isolates entries by workspace", async () => {
    const foreignCaller = callerFor(ownerB);
    const foreign = await foreignCaller.entries.create({
      projectId: fixturesB.projectId,
      startedAt: "2030-03-01T09:00:00Z",
      endedAt: "2030-03-01T10:00:00Z",
      description: "Foreign entry",
    });
    const caller = callerFor(ownerA);

    const listed = await caller.entries.list({ from: "2030-03-01", to: "2030-03-02" });
    expect(listed.items.map((row) => row.id)).not.toContain(foreign.entry.id);
    await expect(caller.entries.get({ id: foreign.entry.id })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    await expect(
      caller.entries.update({ id: foreign.entry.id, description: "Stolen" }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(caller.entries.delete({ id: foreign.entry.id })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    await expect(
      caller.entries.split({ id: foreign.entry.id, at: "2030-03-01T09:30:00Z" }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(caller.entries.merge({ ids: [foreign.entry.id] })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    await expect(
      caller.entries.bulkUpdate({ ids: [foreign.entry.id], billable: false }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(foreignCaller.entries.get({ id: foreign.entry.id })).resolves.toMatchObject({
      id: foreign.entry.id,
    });
  });
});

describe("entries list time zone handling", () => {
  it("resolves an inclusive local date range across DST transitions", async () => {
    const rome = await createAccount(ownerA.workspaceId, "member", "rome", "Europe/Rome");
    const caller = callerFor(rome);

    const make = async (startedAt: string, endedAt: string) =>
      (
        await caller.entries.create({
          description: `DST ${randomUUID()}`,
          startedAt,
          endedAt,
        })
      ).entry;

    const beforeSpring = await make("2026-03-28T22:30:00Z", "2026-03-28T23:30:00Z");
    const springStart = await make("2026-03-28T23:30:00Z", "2026-03-29T00:30:00Z");
    const springEnd = await make("2026-03-29T21:30:00Z", "2026-03-29T22:30:00Z");
    const afterSpring = await make("2026-03-29T22:30:00Z", "2026-03-29T23:30:00Z");

    const springDay = await caller.entries.list({ from: "2026-03-29", to: "2026-03-29" });
    const springIds = springDay.items.map((row) => row.id);
    expect(springIds).toContain(springStart.id);
    expect(springIds).toContain(springEnd.id);
    expect(springIds).not.toContain(beforeSpring.id);
    expect(springIds).not.toContain(afterSpring.id);

    const beforeAutumn = await make("2026-10-24T21:30:00Z", "2026-10-24T22:30:00Z");
    const autumnStart = await make("2026-10-24T22:30:00Z", "2026-10-24T23:30:00Z");
    const autumnEnd = await make("2026-10-25T22:30:00Z", "2026-10-25T23:30:00Z");
    const afterAutumn = await make("2026-10-25T23:30:00Z", "2026-10-26T00:30:00Z");

    const autumnDay = await caller.entries.list({ from: "2026-10-25", to: "2026-10-25" });
    const autumnIds = autumnDay.items.map((row) => row.id);
    expect(autumnIds).toContain(autumnStart.id);
    expect(autumnIds).toContain(autumnEnd.id);
    expect(autumnIds).not.toContain(beforeAutumn.id);
    expect(autumnIds).not.toContain(afterAutumn.id);
  });
});

describe("timer router", () => {
  it("returns the current timer and starts and stops it atomically", async () => {
    const timerAccount = await createAccount(ownerA.workspaceId, "member", "timer");
    const caller = callerFor(timerAccount);
    const tagId = await createTag(ownerA.workspaceId);

    await expect(caller.timer.current()).resolves.toBeNull();

    const first = await caller.timer.start({
      startedAt: "2031-03-01T08:00:00Z",
      projectId: fixturesA.projectId,
      taskId: fixturesA.taskId,
      description: "First",
      tagIds: [tagId],
    });
    expect(first.entry).toMatchObject({
      userId: timerAccount.userId,
      workspaceId: timerAccount.workspaceId,
      endedAt: null,
      durationSeconds: "0",
      tagIds: [tagId],
    });
    await expect(caller.timer.current()).resolves.toEqual(first.entry);

    const second = await caller.timer.start({
      startedAt: "2031-03-01T09:00:00Z",
      description: "Second",
    });
    expect(second.entry.id).not.toBe(first.entry.id);
    await expect(caller.entries.get({ id: first.entry.id })).resolves.toMatchObject({
      endedAt: "2031-03-01T09:00:00.000Z",
      durationSeconds: "3600",
    });
    await expect(caller.timer.current()).resolves.toEqual(second.entry);

    const stopped = await caller.timer.stop({ endedAt: "2031-03-01T10:15:00Z" });
    expect(stopped.entry).toMatchObject({
      id: second.entry.id,
      endedAt: "2031-03-01T10:15:00.000Z",
      durationSeconds: "4500",
    });
    await expect(caller.timer.current()).resolves.toBeNull();
    await expect(caller.timer.stop({ endedAt: "2031-03-01T11:00:00Z" })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });

  it("leaves exactly one running timer after two concurrent starts", async () => {
    const timerAccount = await createAccount(ownerA.workspaceId, "member", "concurrent");
    const caller = callerFor(timerAccount);
    const startedAt = "2031-03-03T08:00:00Z";

    const results = await Promise.all([
      caller.timer.start({ startedAt, description: "Concurrent A" }),
      caller.timer.start({ startedAt, description: "Concurrent B" }),
    ]);
    expect(results).toHaveLength(2);

    const rows = await database.sql<IdRow[]>`
      select id from time_entries
      where user_id = ${timerAccount.userId} and ended_at is null and deleted_at is null
    `;
    expect(rows).toHaveLength(1);
    const current = await caller.timer.current();
    expect(current).not.toBeNull();
    expect(rows[0]?.id).toBe(current?.id);
    await caller.timer.stop({ endedAt: "2031-03-03T09:00:00Z" });
  });

  it("isolates the running timer per user and workspace", async () => {
    const ownerCaller = callerFor(ownerA);
    const foreignCaller = callerFor(ownerB);
    const memberCaller = callerFor(memberA);

    const foreign = await foreignCaller.timer.start({
      startedAt: "2031-04-01T08:00:00Z",
      description: "Foreign timer",
    });

    await expect(ownerCaller.timer.current()).resolves.toBeNull();
    await expect(ownerCaller.timer.stop({ entryId: foreign.entry.id })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    await expect(foreignCaller.timer.current()).resolves.toEqual(foreign.entry);
    await expect(memberCaller.timer.current()).resolves.toBeNull();
    await foreignCaller.timer.stop({ endedAt: "2031-04-01T09:00:00Z" });
  });

  it("rejects viewer timer mutations", async () => {
    const viewer = callerFor(viewerA);
    await expect(viewer.timer.current()).resolves.toBeNull();
    await expect(viewer.timer.start({ startedAt: "2031-05-01T08:00:00Z" })).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await expect(viewer.timer.stop({ endedAt: "2031-05-01T09:00:00Z" })).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
  });
});
