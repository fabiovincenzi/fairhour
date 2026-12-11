import { randomUUID } from "node:crypto";
import { WebhooksRepository, forWorkspace } from "@fairhour/db";
import { createTestDatabase, type TestDatabase } from "@fairhour/db/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Context, WorkspaceRole } from "../src/context.ts";
import { createLogger } from "../src/logger.ts";
import { createCaller } from "../src/routers/index.ts";

const logger = createLogger({ level: "silent" });
const PUBLIC_URL = "https://93.184.216.34/hooks/fairhour";

let database: TestDatabase;

interface Account {
  readonly userId: string;
  readonly workspaceId: string;
  readonly membershipId: string;
  readonly role: WorkspaceRole;
  readonly context: Context;
}

interface IdRow {
  id: string;
}

let ownerA: Account;
let adminA: Account;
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
    membershipId: row.id,
    role,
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

function scopeFor(account: Account) {
  return forWorkspace(database.db, {
    workspaceId: account.workspaceId,
    userId: account.userId,
    membershipId: account.membershipId,
    role: account.role,
  });
}

beforeAll(async () => {
  database = await createTestDatabase();

  const workspaceA = await createWorkspace("webhooks-a");
  const workspaceB = await createWorkspace("webhooks-b");

  ownerA = await createAccount(workspaceA, "owner", "owner-a");
  adminA = await createAccount(workspaceA, "admin", "admin-a");
  memberA = await createAccount(workspaceA, "member", "member-a");
  viewerA = await createAccount(workspaceA, "viewer", "viewer-a");
  ownerB = await createAccount(workspaceB, "owner", "owner-b");
});

afterAll(async () => {
  await database.drop();
});

describe("webhooks router", () => {
  it("creates a webhook and returns the signing secret once", async () => {
    const caller = callerFor(ownerA);
    const created = await caller.webhooks.create({
      name: "Accounting",
      url: PUBLIC_URL,
      events: ["time_entry.created", "invoice.computed"],
    });

    expect(created.secret).toMatch(/^whsec_/);
    expect(created.webhook).toMatchObject({
      workspaceId: ownerA.workspaceId,
      name: "Accounting",
      url: PUBLIC_URL,
      events: ["time_entry.created", "invoice.computed"],
      active: true,
      archivedAt: null,
    });
    expect(created.webhook).not.toHaveProperty("secret");

    const list = await caller.webhooks.list();
    const row = list.items.find((item) => item.id === created.webhook.id);
    expect(row).toMatchObject({ name: "Accounting" });
    expect(row).not.toHaveProperty("secret");
  });

  it("updates, rotates the secret and archives a webhook", async () => {
    const caller = callerFor(adminA);
    const created = await caller.webhooks.create({
      url: PUBLIC_URL,
      events: ["time_entry.created"],
    });

    const updated = await caller.webhooks.update({
      id: created.webhook.id,
      name: "Nightly export",
      events: ["time_entry.updated"],
      active: false,
    });
    expect(updated).toMatchObject({
      name: "Nightly export",
      events: ["time_entry.updated"],
      active: false,
    });

    const rotated = await caller.webhooks.rotateSecret({ id: created.webhook.id });
    expect(rotated.secret).not.toBe(created.secret);
    expect(rotated.webhook.id).toBe(created.webhook.id);

    await caller.webhooks.archive({ id: created.webhook.id });
    expect((await caller.webhooks.list()).items.map((item) => item.id)).not.toContain(
      created.webhook.id,
    );
    const all = await caller.webhooks.list({ includeArchived: true });
    expect(all.items.find((item) => item.id === created.webhook.id)?.archivedAt).not.toBeNull();
  });

  it("lists the delivery log of a webhook", async () => {
    const caller = callerFor(ownerA);
    const created = await caller.webhooks.create({
      url: PUBLIC_URL,
      events: ["time_entry.created"],
    });
    const delivery = await scopeFor(ownerA)
      .repository(WebhooksRepository)
      .enqueueDelivery({
        webhookId: created.webhook.id,
        event: "time_entry.created",
        payload: { id: "entry-1" },
      });
    expect(delivery).not.toBeNull();
    if (delivery === null) throw new Error("expected a delivery");

    const page = await caller.webhooks.deliveries({ id: created.webhook.id });
    expect(page.items).toEqual([
      expect.objectContaining({
        id: delivery.id,
        webhookId: created.webhook.id,
        event: "time_entry.created",
        status: "pending",
      }),
    ]);
  });

  it("keeps webhooks and deliveries isolated per workspace", async () => {
    const created = await callerFor(ownerA).webhooks.create({
      url: PUBLIC_URL,
      events: ["time_entry.created"],
    });
    await scopeFor(ownerA)
      .repository(WebhooksRepository)
      .enqueueDelivery({
        webhookId: created.webhook.id,
        event: "time_entry.created",
        payload: { id: "entry-1" },
      });

    const foreign = callerFor(ownerB);
    await expect(foreign.webhooks.get({ id: created.webhook.id })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    await expect(
      foreign.webhooks.update({ id: created.webhook.id, name: "Stolen" }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(foreign.webhooks.archive({ id: created.webhook.id })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    await expect(foreign.webhooks.rotateSecret({ id: created.webhook.id })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    await expect(foreign.webhooks.deliveries({ id: created.webhook.id })).resolves.toMatchObject({
      items: [],
    });
  });

  it("requires a manager role for webhook settings", async () => {
    for (const account of [memberA, viewerA]) {
      await expect(callerFor(account).webhooks.list()).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(
        callerFor(account).webhooks.create({ url: PUBLIC_URL, events: ["time_entry.created"] }),
      ).rejects.toMatchObject({ code: "FORBIDDEN" });
    }
  });

  it("refuses private and malformed targets", async () => {
    const caller = callerFor(ownerA);
    for (const url of [
      "https://127.0.0.1/hook",
      "https://localhost/hook",
      "http://example.com/hook",
    ]) {
      await expect(
        caller.webhooks.create({ url, events: ["time_entry.created"] }),
      ).rejects.toMatchObject({ code: "BAD_REQUEST" });
    }

    await expect(caller.webhooks.create({ url: PUBLIC_URL, events: [] })).rejects.toMatchObject({
      code: "BAD_REQUEST",
    });
  });
});
