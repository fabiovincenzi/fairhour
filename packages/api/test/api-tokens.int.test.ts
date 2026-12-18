import { randomUUID } from "node:crypto";
import { createTestDatabase, type TestDatabase } from "@fairhour/db/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Context, WorkspaceRole } from "../src/context.ts";
import { createLogger } from "../src/logger.ts";
import { createCaller } from "../src/routers/index.ts";

const logger = createLogger({ level: "silent" });

let database: TestDatabase;

interface Account {
  readonly userId: string;
  readonly workspaceId: string;
  readonly context: Context;
}

interface IdRow {
  id: string;
}

let ownerA: Account;
let memberA: Account;
let viewerA: Account;
let ownerB: Account;

async function createUser(label: string): Promise<string> {
  const id = randomUUID();
  await database.sql`
    insert into users (id, name, email)
    values (${id}, ${`${label} User`}, ${`${id}@example.com`})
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
): Promise<Account> {
  const userId = await createUser(label);
  const [row] = await database.sql<IdRow[]>`
    insert into memberships (workspace_id, user_id, role)
    values (${workspaceId}, ${userId}, ${role})
    returning id
  `;
  if (row === undefined) throw new Error("membership insert returned no row");

  return {
    userId,
    workspaceId,
    context: {
      session: {
        id: `session-${row.id}`,
        userId,
        expiresAt: new Date("2027-01-01T00:00:00.000Z"),
      },
      workspace: { id: workspaceId, membershipId: row.id, role },
      logger,
      db: database.db,
    },
  };
}

function callerFor(account: Account) {
  return createCaller(account.context);
}

beforeAll(async () => {
  database = await createTestDatabase();

  const workspaceA = await createWorkspace("tokens-a");
  const workspaceB = await createWorkspace("tokens-b");

  ownerA = await createAccount(workspaceA, "owner", "owner-a");
  memberA = await createAccount(workspaceA, "member", "member-a");
  viewerA = await createAccount(workspaceA, "viewer", "viewer-a");
  ownerB = await createAccount(workspaceB, "owner", "owner-b");
});

afterAll(async () => {
  await database.drop();
});

describe("apiTokens router", () => {
  it("creates a scoped token with an expiry and shows the secret once", async () => {
    const caller = callerFor(ownerA);
    const created = await caller.apiTokens.create({
      name: "Deploy bot",
      scopes: ["read", "write"],
      expiresAt: "2027-01-01T00:00:00.000Z",
    });

    expect(created.token).toMatch(/^fh_[0-9a-f]{8}_/);
    expect(created.apiToken).toMatchObject({
      workspaceId: ownerA.workspaceId,
      userId: ownerA.userId,
      name: "Deploy bot",
      scopes: ["read", "write"],
      expiresAt: "2027-01-01T00:00:00.000Z",
      lastUsedAt: null,
      revokedAt: null,
    });
    expect(created.token.startsWith(`${created.apiToken.tokenPrefix}_`)).toBe(true);
    expect(created.apiToken).not.toHaveProperty("tokenHash");

    const listed = await caller.apiTokens.list();
    const row = listed.items.find((item) => item.id === created.apiToken.id);
    expect(row).toMatchObject({ name: "Deploy bot", scopes: ["read", "write"] });
    expect(row).not.toHaveProperty("token");
    expect(row).not.toHaveProperty("tokenHash");
  });

  it("keeps tokens personal and workspace-scoped", async () => {
    const created = await callerFor(memberA).apiTokens.create({
      name: "Member token",
      scopes: ["read"],
      expiresAt: null,
    });

    expect((await callerFor(ownerA).apiTokens.list()).items.map((item) => item.id)).not.toContain(
      created.apiToken.id,
    );
    expect(
      (await callerFor(ownerB).apiTokens.list({ includeRevoked: true })).items.map(
        (item) => item.id,
      ),
    ).not.toContain(created.apiToken.id);

    await expect(
      callerFor(ownerA).apiTokens.revoke({ id: created.apiToken.id }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("revokes a token and hides it from the default list", async () => {
    const caller = callerFor(ownerA);
    const created = await caller.apiTokens.create({
      name: "Temporary",
      scopes: ["write"],
      expiresAt: null,
    });

    await caller.apiTokens.revoke({ id: created.apiToken.id });

    expect((await caller.apiTokens.list()).items.map((item) => item.id)).not.toContain(
      created.apiToken.id,
    );
    const withRevoked = await caller.apiTokens.list({ includeRevoked: true });
    expect(withRevoked.items.map((item) => item.id)).toContain(created.apiToken.id);
    expect(
      withRevoked.items.find((item) => item.id === created.apiToken.id)?.revokedAt,
    ).not.toBeNull();
  });

  it("lets a viewer manage their own tokens", async () => {
    const caller = callerFor(viewerA);
    const created = await caller.apiTokens.create({
      name: "Viewer token",
      scopes: ["read"],
      expiresAt: null,
    });

    expect((await caller.apiTokens.list()).items.map((item) => item.id)).toContain(
      created.apiToken.id,
    );
    await caller.apiTokens.revoke({ id: created.apiToken.id });
    expect((await caller.apiTokens.list()).items.map((item) => item.id)).not.toContain(
      created.apiToken.id,
    );
  });

  it("rejects empty or duplicated scopes", async () => {
    const caller = callerFor(ownerA);
    await expect(
      caller.apiTokens.create({ name: "No scope", scopes: [], expiresAt: null }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    await expect(
      caller.apiTokens.create({
        name: "Duplicate",
        scopes: ["read", "read"],
        expiresAt: null,
      }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });
});
