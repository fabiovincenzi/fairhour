import { randomUUID } from "node:crypto";
import type { ResourceStore, RestBackendContext } from "@fairhour/api";
import { createDatabaseClient, migrateDatabase, parseEnv, type DatabaseClient } from "@fairhour/db";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { createTimeEntryStore } from "./_backend";

interface TestDatabase {
  readonly client: DatabaseClient;
  drop(): Promise<void>;
}

interface TimeEntryRow {
  readonly id: string;
  readonly workspaceId: string;
  readonly description: string;
  readonly startedAt: string;
}

function quoteIdentifier(value: string): string {
  return `"${value.replaceAll('"', '""')}"`;
}

/** A dedicated, migrated database per test file, mirroring the `@fairhour/db` harness. */
async function createTestDatabase(): Promise<TestDatabase> {
  const env = parseEnv();
  const baseUrl = new URL(env.TEST_DATABASE_URL ?? env.DATABASE_URL);
  const name = `fairhour_web_it_${process.pid.toString(36)}_${randomUUID().replaceAll("-", "").slice(0, 12)}`;
  const admin = createDatabaseClient({ ...env, DATABASE_URL: baseUrl.toString() });

  try {
    await admin.sql.unsafe(`CREATE DATABASE ${quoteIdentifier(name)}`);
  } catch (error) {
    await admin.close();
    throw error;
  }

  const url = new URL(baseUrl);
  url.pathname = `/${name}`;
  const client = createDatabaseClient({ ...env, DATABASE_URL: url.toString() });

  try {
    await migrateDatabase(client);
  } catch (error) {
    await client.close();
    await admin.sql.unsafe(`DROP DATABASE IF EXISTS ${quoteIdentifier(name)} WITH (FORCE)`);
    await admin.close();
    throw error;
  }

  let dropped = false;
  return {
    client,
    drop: async () => {
      if (dropped) return;
      dropped = true;
      try {
        await client.close();
        await admin.sql.unsafe(`DROP DATABASE IF EXISTS ${quoteIdentifier(name)} WITH (FORCE)`);
      } finally {
        await admin.close();
      }
    },
  };
}

async function createWorkspace(database: TestDatabase, label: string): Promise<RestBackendContext> {
  const userId = randomUUID();
  await database.client.sql`
    insert into users (id, name, email)
    values (${userId}, ${label}, ${`${userId}@example.com`})
  `;

  const slug = `${label}-${randomUUID().slice(0, 8)}`;
  const [workspace] = await database.client.sql<{ id: string }[]>`
    insert into workspaces (name, slug) values (${slug}, ${slug}) returning id
  `;
  if (workspace === undefined) throw new Error("workspace insert returned no row");

  const [membership] = await database.client.sql<{ id: string }[]>`
    insert into memberships (workspace_id, user_id, role)
    values (${workspace.id}, ${userId}, 'owner')
    returning id
  `;
  if (membership === undefined) throw new Error("membership insert returned no row");

  return {
    workspaceId: workspace.id,
    userId,
    membershipId: membership.id,
    role: "owner",
  };
}

interface WorkspacePair {
  readonly first: RestBackendContext;
  readonly second: RestBackendContext;
}

let database: TestDatabase;

async function createWorkspacePair(label: string): Promise<WorkspacePair> {
  const first = await createWorkspace(database, `${label}-a`);
  const second = await createWorkspace(database, `${label}-b`);
  return { first, second };
}

function storeFor(context: RestBackendContext): ResourceStore {
  return createTimeEntryStore(context, database.client);
}

async function createEntry(
  store: ResourceStore,
  input: Record<string, unknown>,
): Promise<TimeEntryRow> {
  return (await store.create(input)) as TimeEntryRow;
}

function idsOf(rows: readonly unknown[]): string[] {
  return rows.map((row) => (row as TimeEntryRow).id);
}

beforeAll(async () => {
  database = await createTestDatabase();
});

afterAll(async () => {
  await database.drop();
});

describe("time entries store: tenant isolation", () => {
  it("lists only the rows of its workspace and paginates with a cursor", async () => {
    const { first, second } = await createWorkspacePair("list");
    const firstStore = storeFor(first);
    const secondStore = storeFor(second);

    const expectedFirstIds: string[] = [];
    for (const day of ["01", "02", "03", "04", "05"]) {
      const entry = await createEntry(firstStore, {
        description: `First ${day}`,
        startedAt: `2026-01-${day}T08:00:00Z`,
        endedAt: `2026-01-${day}T09:00:00Z`,
      });
      expectedFirstIds.push(entry.id);
    }
    const expectedSecondIds: string[] = [];
    for (const day of ["01", "02", "03"]) {
      const entry = await createEntry(secondStore, {
        description: `Second ${day}`,
        startedAt: `2026-03-${day}T08:00:00Z`,
        endedAt: `2026-03-${day}T09:00:00Z`,
      });
      expectedSecondIds.push(entry.id);
    }

    // The second workspace's rows are newer, so a missing tenant filter would surface them first.
    const collected: string[] = [];
    let cursor: string | null = null;
    do {
      const page = await firstStore.list({ limit: 2, ...(cursor === null ? {} : { cursor }) });
      expect(page.items).toHaveLength(page.nextCursor === null ? 1 : 2);
      collected.push(...idsOf(page.items));
      cursor = page.nextCursor;
    } while (cursor !== null);

    expect(collected).toHaveLength(expectedFirstIds.length);
    expect(collected.sort()).toEqual([...expectedFirstIds].sort());
    expect(collected.some((id) => expectedSecondIds.includes(id))).toBe(false);

    const secondPage = await secondStore.list({});
    expect(idsOf(secondPage.items).sort()).toEqual([...expectedSecondIds].sort());

    const firstEntryId = expectedFirstIds[0];
    const secondEntryId = expectedSecondIds[0];
    expect(await firstStore.get(firstEntryId ?? "")).not.toBeNull();
    expect(await firstStore.get(secondEntryId ?? "")).toBeNull();
    expect(await secondStore.get(secondEntryId ?? "")).not.toBeNull();
  });

  it("cannot update another workspace's row", async () => {
    const { first, second } = await createWorkspacePair("update");
    const firstStore = storeFor(first);
    const secondStore = storeFor(second);

    const foreign = await createEntry(secondStore, {
      description: "Foreign",
      startedAt: "2026-02-01T08:00:00Z",
      endedAt: "2026-02-01T09:00:00Z",
    });

    await expect(firstStore.update(foreign.id, { description: "stolen" })).resolves.toBeNull();
    expect(await secondStore.get(foreign.id)).toMatchObject({ description: "Foreign" });

    const own = await createEntry(firstStore, {
      description: "Own",
      startedAt: "2026-02-02T08:00:00Z",
      endedAt: "2026-02-02T09:00:00Z",
    });
    await expect(firstStore.update(own.id, { description: "Updated" })).resolves.toMatchObject({
      description: "Updated",
    });
    expect(await secondStore.get(own.id)).toBeNull();
  });

  it("cannot delete another workspace's row", async () => {
    const { first, second } = await createWorkspacePair("delete");
    const firstStore = storeFor(first);
    const secondStore = storeFor(second);

    const foreign = await createEntry(secondStore, {
      description: "Foreign",
      startedAt: "2026-03-01T08:00:00Z",
      endedAt: "2026-03-01T09:00:00Z",
    });

    await expect(firstStore.delete(foreign.id)).resolves.toBe(false);
    expect(await secondStore.get(foreign.id)).not.toBeNull();

    const own = await createEntry(firstStore, {
      description: "Own",
      startedAt: "2026-03-02T08:00:00Z",
      endedAt: "2026-03-02T09:00:00Z",
    });
    await expect(firstStore.delete(own.id)).resolves.toBe(true);
    expect(await firstStore.get(own.id)).toBeNull();
    expect(await secondStore.get(own.id)).toBeNull();
  });

  it("forbids a member from changing another user's entry", async () => {
    const { first, second } = await createWorkspacePair("ownership");
    const ownerStore = storeFor(first);
    const entry = await createEntry(ownerStore, {
      description: "Original",
      startedAt: "2026-04-01T08:00:00Z",
      endedAt: "2026-04-01T09:00:00Z",
    });

    const memberStore = createTimeEntryStore(
      { ...first, userId: second.userId, role: "member" },
      database.client,
    );
    await expect(memberStore.update(entry.id, { description: "stolen" })).rejects.toMatchObject({
      status: 403,
    });
    await expect(memberStore.delete(entry.id)).rejects.toMatchObject({ status: 403 });
    expect(await ownerStore.get(entry.id)).toMatchObject({ description: "Original" });
  });

  it("maps a database constraint violation to a repository error", async () => {
    const { first } = await createWorkspacePair("constraint");
    const store = storeFor(first);
    const entry = await createEntry(store, {
      description: "Work",
      startedAt: "2026-04-02T09:00:00Z",
      endedAt: "2026-04-02T10:00:00Z",
    });

    await expect(store.update(entry.id, { endedAt: "2026-04-02T08:00:00Z" })).rejects.toMatchObject(
      { code: "constraint-violation" },
    );
  });
});
