import { randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { forWorkspace, WorkspaceRepository } from "../src/repositories/base.ts";
import type { WorkspaceContext } from "../src/repositories/context.ts";
import { NotFoundError } from "../src/repositories/errors.ts";
import { tags } from "../src/schema/tags.ts";
import { createTestDatabase, type TestDatabase } from "./harness.ts";
import { describeTenantIsolation } from "./tenant-isolation.ts";

interface IdRow {
  id: string;
}

interface CountRow {
  count: number;
}

/** A small repository over `tags`, used to exercise the foundation and the isolation kit. */
class TagRepository extends WorkspaceRepository {
  async get(id: string) {
    const [row] = await this.db.select().from(tags).where(this.tenantWhere(tags, id)).limit(1);
    return row ?? null;
  }

  async findByName(name: string) {
    const [row] = await this.db
      .select()
      .from(tags)
      .where(and(eq(tags.workspaceId, this.ctx.workspaceId), eq(tags.name, name)))
      .limit(1);
    return row ?? null;
  }

  async create(name: string) {
    const [row] = await this.db
      .insert(tags)
      .values({
        workspaceId: this.ctx.workspaceId,
        name,
        createdBy: this.ctx.userId,
        updatedBy: this.ctx.userId,
      })
      .returning();
    return this.requireRow(row, "tag", name);
  }

  async rename(id: string, name: string) {
    const [row] = await this.db
      .update(tags)
      .set({ name, updatedBy: this.ctx.userId, updatedAt: new Date() })
      .where(this.tenantWhere(tags, id))
      .returning();
    return this.requireRow(row, "tag", id);
  }

  async remove(id: string): Promise<void> {
    const [row] = await this.db
      .delete(tags)
      .where(this.tenantWhere(tags, id))
      .returning({ id: tags.id });
    this.requireRow(row, "tag", id);
  }
}

let database: TestDatabase;
let firstWorkspace: string;
let secondWorkspace: string;
let firstContext: WorkspaceContext;
let secondContext: WorkspaceContext;

async function createWorkspace(label: string): Promise<string> {
  const slug = `${label.toLowerCase()}-${randomUUID().slice(0, 8)}`;
  const [row] = await database.sql<IdRow[]>`
    insert into workspaces (name, slug) values (${slug}, ${slug}) returning id
  `;
  if (row === undefined) throw new Error("workspace insert returned no row");
  return row.id;
}

async function createMembership(
  workspaceId: string,
  userId: string,
  role: WorkspaceContext["role"],
): Promise<string> {
  const [row] = await database.sql<IdRow[]>`
    insert into memberships (workspace_id, user_id, role)
    values (${workspaceId}, ${userId}, ${role})
    returning id
  `;
  if (row === undefined) throw new Error("membership insert returned no row");
  return row.id;
}

beforeAll(async () => {
  database = await createTestDatabase();

  const userId = randomUUID();
  await database.sql`
    insert into users (id, name, email)
    values (${userId}, 'Isolation User', ${`${userId}@example.com`})
  `;

  firstWorkspace = await createWorkspace("tenant-a");
  secondWorkspace = await createWorkspace("tenant-b");

  firstContext = {
    workspaceId: firstWorkspace,
    userId,
    membershipId: await createMembership(firstWorkspace, userId, "owner"),
    role: "owner",
  };
  secondContext = {
    workspaceId: secondWorkspace,
    userId,
    membershipId: await createMembership(secondWorkspace, userId, "owner"),
    role: "owner",
  };
});

afterAll(async () => {
  await database.drop();
});

describeTenantIsolation({
  name: "tags",
  setup: async () => {
    const secondRepository = forWorkspace(database.db, secondContext).repository(TagRepository);
    const foreign = await secondRepository.create(`foreign-${randomUUID()}`);

    const firstRepository = forWorkspace(database.db, firstContext).repository(TagRepository);

    return {
      foreignId: foreign.id,
      get: (id: string) => firstRepository.get(id),
      update: (id: string) => firstRepository.rename(id, "stolen"),
      remove: (id: string) => firstRepository.remove(id),
      readForeign: () => secondRepository.get(foreign.id),
    };
  },
});

describe("tag repository", () => {
  it("reads, updates and deletes its own workspace's rows", async () => {
    const repository = forWorkspace(database.db, firstContext).repository(TagRepository);

    const created = await repository.create(`own-${randomUUID()}`);
    expect(await repository.get(created.id)).toMatchObject({ id: created.id, name: created.name });

    const renamed = await repository.rename(created.id, `renamed-${randomUUID()}`);
    expect(renamed.id).toBe(created.id);
    expect((await repository.get(created.id))?.name).toBe(renamed.name);

    await repository.remove(created.id);
    expect(await repository.get(created.id)).toBeNull();
    await expect(repository.remove(created.id)).rejects.toBeInstanceOf(NotFoundError);
  });

  it("rolls back a transaction through the scope helper", async () => {
    const scope = forWorkspace(database.db, firstContext);
    const name = `rollback-${randomUUID()}`;

    await expect(
      scope.transaction(async (transaction) => {
        await transaction.repository(TagRepository).create(name);
        throw new Error("force rollback");
      }),
    ).rejects.toThrow("force rollback");

    expect(
      await forWorkspace(database.db, firstContext).repository(TagRepository).findByName(name),
    ).toBeNull();
  });

  it("cannot reference another workspace's parent row", async () => {
    const [client] = await database.sql<IdRow[]>`
      insert into clients (workspace_id, name, country, currency)
      values (${firstWorkspace}, ${`Client ${randomUUID()}`}, 'IT', 'EUR')
      returning id
    `;
    if (client === undefined) throw new Error("client insert returned no row");

    await expect(
      database.sql`
        insert into projects (workspace_id, client_id, name, currency)
        values (${secondWorkspace}, ${client.id}, 'Cross tenant project', 'EUR')
      `,
    ).rejects.toThrow(/projects_workspace_client_fk|foreign key/i);

    const [kept] = await database.sql<CountRow[]>`
      select count(*)::int as count from projects where workspace_id = ${secondWorkspace}
    `;
    expect(kept?.count).toBe(0);
  });
});
