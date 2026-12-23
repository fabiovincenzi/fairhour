import { randomUUID } from "node:crypto";
import { createTestDatabase, type TestDatabase } from "@fairhour/db/testing";
import { ShareLinksRepository, forWorkspace, reportShareParamsSchema } from "@fairhour/db";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Context, WorkspaceRole } from "../src/context.ts";
import { createLogger } from "../src/logger.ts";
import { createCaller } from "../src/routers/index.ts";

const logger = createLogger({ level: "silent" });
const SECRET = "api-share-links-test-secret-0123456789abcdef";
const EXPIRES_AT = "2030-01-01T00:00:00.000Z";

let database: TestDatabase;

interface IdRow {
  id: string;
}

interface Account {
  readonly userId: string;
  readonly workspaceId: string;
  readonly membershipId: string;
  readonly context: Context;
}

interface Fixtures {
  readonly clientId: string;
  readonly projectId: string;
  readonly otherClientId: string;
  readonly otherProjectId: string;
}

let ownerA: Account;
let ownerB: Account;
let fixturesA: Fixtures;

async function createUser(label: string, timeZone: string): Promise<string> {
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

async function createAccount(
  workspaceId: string,
  role: WorkspaceRole,
  label: string,
  timeZone = "Europe/Rome",
): Promise<Account> {
  const userId = await createUser(label, timeZone);
  const [row] = await database.sql<IdRow[]>`
    insert into memberships (workspace_id, user_id, role)
    values (${workspaceId}, ${userId}, ${role})
    returning id
  `;
  if (row === undefined) throw new Error("membership insert returned no row");
  const membershipId = row.id;
  return {
    userId,
    workspaceId,
    membershipId,
    context: {
      session: {
        id: `session-${membershipId}`,
        userId,
        expiresAt: new Date("2027-01-01T00:00:00.000Z"),
      },
      workspace: { id: workspaceId, membershipId, role },
      logger,
      shareLinkSecret: SECRET,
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

function callerFor(account: Account) {
  return createCaller(account.context);
}

function publicCaller(secret: string = SECRET) {
  return createCaller({
    session: null,
    workspace: null,
    logger,
    shareLinkSecret: secret,
    db: database.db,
  });
}

function tamper(token: string): string {
  return `${token.slice(0, -1)}${token.endsWith("A") ? "B" : "A"}`;
}

beforeAll(async () => {
  database = await createTestDatabase();
  const workspaceA = await createWorkspace("share-a");
  const workspaceB = await createWorkspace("share-b");
  ownerA = await createAccount(workspaceA, "owner", "owner-a");
  ownerB = await createAccount(workspaceB, "owner", "owner-b");

  const clientId = await createClient(workspaceA);
  const projectId = await createProject(workspaceA, clientId);
  const otherClientId = await createClient(workspaceA);
  const otherProjectId = await createProject(workspaceA, otherClientId);
  fixturesA = { clientId, projectId, otherClientId, otherProjectId };

  const callerA = callerFor(ownerA);
  await callerA.rates.set({ scope: "workspace", unit: "hour", amount: "50", currency: "EUR" });
  await callerA.entries.create({
    projectId,
    taskId: null,
    description: "First day",
    startedAt: "2026-03-29T08:00:00Z",
    endedAt: "2026-03-29T10:00:00Z",
    billable: true,
    source: "web",
    tagIds: [],
  });
  await callerA.entries.create({
    projectId,
    taskId: null,
    description: "Second day",
    startedAt: "2026-03-30T08:00:00Z",
    endedAt: "2026-03-30T09:00:00Z",
    billable: true,
    source: "web",
    tagIds: [],
  });
  await callerA.entries.create({
    projectId: otherProjectId,
    taskId: null,
    description: "Other client work",
    startedAt: "2026-03-29T12:00:00Z",
    endedAt: "2026-03-29T16:00:00Z",
    billable: true,
    source: "web",
    tagIds: [],
  });

  const callerB = callerFor(ownerB);
  await callerB.rates.set({ scope: "workspace", unit: "hour", amount: "70", currency: "GBP" });
  await callerB.entries.create({
    projectId: null,
    taskId: null,
    description: "Foreign work",
    startedAt: "2026-03-29T08:00:00Z",
    endedAt: "2026-03-29T09:00:00Z",
    billable: true,
    source: "web",
    tagIds: [],
  });
});

afterAll(async () => {
  await database.drop();
});

describe("shareLinks router", () => {
  it("creates a signed link, lists it, resolves only report data and revokes immediately", async () => {
    const caller = callerFor(ownerA);
    const created = await caller.shareLinks.create({
      from: "2026-03-01",
      to: "2026-03-31",
      groupBy: "day",
      clientId: fixturesA.clientId,
      expiresAt: EXPIRES_AT,
    });

    expect(created.token.split(".")).toHaveLength(3);
    expect(created.shareLink).toMatchObject({
      workspaceId: ownerA.workspaceId,
      createdBy: ownerA.userId,
      kind: "report",
      expiresAt: EXPIRES_AT,
      revokedAt: null,
      lastAccessedAt: null,
    });
    expect(created.shareLink.params).toMatchObject({
      from: "2026-03-01",
      to: "2026-03-31",
      timeZone: "Europe/Rome",
      groupBy: "day",
      clientId: fixturesA.clientId,
    });
    expect(created.shareLink).not.toHaveProperty("token");
    expect(created.shareLink).not.toHaveProperty("tokenHash");

    const listed = await caller.shareLinks.list();
    expect(listed.items.map((item) => item.id)).toContain(created.shareLink.id);
    expect(listed.items.find((item) => item.id === created.shareLink.id)).not.toHaveProperty(
      "token",
    );

    const resolved = await publicCaller().shareLinks.resolve({ token: created.token });
    expect(Object.keys(resolved).sort()).toEqual(["from", "groupBy", "groups", "to"]);
    expect(resolved.from).toBe("2026-03-01");
    expect(resolved.to).toBe("2026-03-31");
    expect(resolved.groupBy).toBe("day");
    expect(resolved.groups).toEqual([
      {
        key: "2026-03-29",
        label: null,
        seconds: "7200",
        billableSeconds: "7200",
        amounts: [{ amount: "100.00", currency: "EUR" }],
      },
      {
        key: "2026-03-30",
        label: null,
        seconds: "3600",
        billableSeconds: "3600",
        amounts: [{ amount: "50.00", currency: "EUR" }],
      },
    ]);
    expect(JSON.stringify(resolved)).not.toContain(ownerA.workspaceId);
    expect(JSON.stringify(resolved)).not.toContain(ownerA.userId);
    expect(JSON.stringify(resolved)).not.toContain(fixturesA.otherClientId);
    expect(JSON.stringify(resolved)).not.toContain("GBP");

    await caller.shareLinks.revoke({ id: created.shareLink.id });
    await expect(publicCaller().shareLinks.resolve({ token: created.token })).rejects.toMatchObject(
      {
        code: "NOT_FOUND",
      },
    );
    expect((await caller.shareLinks.list()).items.map((item) => item.id)).not.toContain(
      created.shareLink.id,
    );
    const withRevoked = await caller.shareLinks.list({ includeRevoked: true });
    expect(
      withRevoked.items.find((item) => item.id === created.shareLink.id)?.revokedAt,
    ).not.toBeNull();
  });

  it("rejects tampered and expired links", async () => {
    const caller = callerFor(ownerA);
    const created = await caller.shareLinks.create({
      from: "2026-03-01",
      to: "2026-03-31",
      groupBy: "day",
      expiresAt: EXPIRES_AT,
    });

    await expect(
      publicCaller().shareLinks.resolve({ token: tamper(created.token) }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(
      publicCaller("another-share-link-secret-0123456789").shareLinks.resolve({
        token: created.token,
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(
      publicCaller().shareLinks.resolve({ token: "not-a-valid-token" }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });

    const params = reportShareParamsSchema.parse({
      from: "2026-03-01",
      to: "2026-03-31",
      timeZone: "Europe/Rome",
      groupBy: "day",
    });
    const expired = await forWorkspace(database.db, {
      workspaceId: ownerA.workspaceId,
      userId: ownerA.userId,
      membershipId: ownerA.membershipId,
      role: "owner",
    })
      .repository(ShareLinksRepository)
      .create(
        {
          kind: "report",
          params: { ...params },
          expiresAt: "2020-01-01T00:00:00.000Z",
        },
        SECRET,
      );
    await expect(publicCaller().shareLinks.resolve({ token: expired.token })).rejects.toMatchObject(
      { code: "NOT_FOUND" },
    );
  });

  it("isolates links by workspace, requires a session to manage them and validates input", async () => {
    const created = await callerFor(ownerA).shareLinks.create({
      from: "2026-03-01",
      to: "2026-03-31",
      groupBy: "client",
      expiresAt: EXPIRES_AT,
    });

    const listedByB = await callerFor(ownerB).shareLinks.list({ includeRevoked: true });
    expect(listedByB.items.map((item) => item.id)).not.toContain(created.shareLink.id);
    await expect(
      callerFor(ownerB).shareLinks.revoke({ id: created.shareLink.id }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });

    const resolved = await publicCaller().shareLinks.resolve({ token: created.token });
    expect(resolved.groups.map((group) => group.key).sort()).toEqual(
      [fixturesA.clientId, fixturesA.otherClientId].sort(),
    );
    expect(resolved.groups.some((group) => group.key === fixturesA.clientId)).toBe(true);

    const anonymous = createCaller({
      session: null,
      workspace: null,
      logger,
      shareLinkSecret: SECRET,
      db: database.db,
    });
    await expect(
      anonymous.shareLinks.create({
        from: "2026-03-01",
        to: "2026-03-31",
        groupBy: "day",
        expiresAt: EXPIRES_AT,
      }),
    ).rejects.toMatchObject({ code: "UNAUTHORIZED" });

    const unconfigured = createCaller({
      session: ownerA.context.session,
      workspace: ownerA.context.workspace,
      logger,
      db: database.db,
    });
    await expect(
      unconfigured.shareLinks.create({
        from: "2026-03-01",
        to: "2026-03-31",
        groupBy: "day",
        expiresAt: EXPIRES_AT,
      }),
    ).rejects.toMatchObject({ code: "INTERNAL_SERVER_ERROR" });

    const caller = callerFor(ownerA);
    await expect(
      caller.shareLinks.create({
        from: "2026-04-01",
        to: "2026-03-01",
        groupBy: "day",
        expiresAt: EXPIRES_AT,
      }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(
      caller.shareLinks.create({
        from: "2026-03-01",
        to: "2026-03-31",
        groupBy: "day",
        expiresAt: "2020-01-01T00:00:00.000Z",
      }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(
      caller.shareLinks.create({
        from: "2026-03-01",
        to: "2026-03-31",
        groupBy: "day",
        expiresAt: "not-a-date",
      }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });
});
