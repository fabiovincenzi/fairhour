import { randomUUID } from "node:crypto";
import { createTestDatabase, type TestDatabase } from "@fairhour/db/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Context } from "../src/context.ts";
import { createLogger } from "../src/logger.ts";
import { createCaller } from "../src/routers/index.ts";

const logger = createLogger({ level: "silent" });
const PUBLIC_URL = "https://93.184.216.34/hooks/fairhour";

let database: TestDatabase;
let normal: Context;
let demo: Context;

interface IdRow {
  readonly id: string;
}

beforeAll(async () => {
  database = await createTestDatabase();

  const userId = randomUUID();
  const slug = `demo-${randomUUID().slice(0, 8)}`;
  await database.sql`
    insert into users (id, name, email)
    values (${userId}, 'Demo Owner', ${`${userId}@example.com`})
  `;
  const [workspace] = await database.sql<IdRow[]>`
    insert into workspaces (name, slug) values (${slug}, ${slug}) returning id
  `;
  if (workspace === undefined) throw new Error("workspace insert returned no row");
  const [membership] = await database.sql<IdRow[]>`
    insert into memberships (workspace_id, user_id, role)
    values (${workspace.id}, ${userId}, 'owner')
    returning id
  `;
  if (membership === undefined) throw new Error("membership insert returned no row");

  normal = {
    session: {
      id: `session-${membership.id}`,
      userId,
      expiresAt: new Date("2027-01-01T00:00:00.000Z"),
    },
    workspace: { id: workspace.id, membershipId: membership.id, role: "owner" },
    logger,
    db: database.db,
  };
  demo = { ...normal, demoMode: true };
});

afterAll(async () => {
  await database.drop();
});

describe("demo mode", () => {
  it("blocks API token changes but keeps the list readable", async () => {
    const token = await createCaller(normal).apiTokens.create({
      name: "Existing",
      scopes: ["read"],
      expiresAt: null,
    });

    await expect(
      createCaller(demo).apiTokens.create({
        name: "Blocked",
        scopes: ["read"],
        expiresAt: null,
      }),
    ).rejects.toMatchObject({
      code: "FORBIDDEN",
      message: "API token management is disabled in demo mode",
    });
    await expect(
      createCaller(demo).apiTokens.revoke({ id: token.apiToken.id }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(createCaller(demo).apiTokens.list()).resolves.toMatchObject({
      items: [expect.objectContaining({ id: token.apiToken.id })],
    });
  });

  it("blocks webhook changes but keeps the list readable", async () => {
    const created = await createCaller(normal).webhooks.create({
      name: "Existing",
      url: PUBLIC_URL,
      events: ["time_entry.created"],
    });

    await expect(
      createCaller(demo).webhooks.create({
        name: "Blocked",
        url: PUBLIC_URL,
        events: ["time_entry.created"],
      }),
    ).rejects.toMatchObject({
      code: "FORBIDDEN",
      message: "Webhook management is disabled in demo mode",
    });
    await expect(
      createCaller(demo).webhooks.archive({ id: created.webhook.id }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(
      createCaller(demo).webhooks.rotateSecret({ id: created.webhook.id }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(createCaller(demo).webhooks.list()).resolves.toMatchObject({
      items: [expect.objectContaining({ id: created.webhook.id })],
    });
  });
});
