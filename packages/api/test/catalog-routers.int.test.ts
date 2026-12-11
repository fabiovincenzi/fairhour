import { randomUUID } from "node:crypto";
import { createTestDatabase, type TestDatabase } from "@fairhour/db/testing";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { z } from "zod";
import type { Context, WorkspaceRole } from "../src/context.ts";
import type { clientCreateInput } from "../src/routers/clients.ts";
import type { projectCreateInput } from "../src/routers/projects.ts";
import type { tagCreateInput } from "../src/routers/tags.ts";
import type { taskCreateInput } from "../src/routers/tasks.ts";
import { createLogger } from "../src/logger.ts";
import { createCaller } from "../src/routers/index.ts";

const logger = createLogger({ level: "silent" });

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
): Promise<Account> {
  const userId = await createUser(label);
  const membershipId = await createMembership(workspaceId, userId, role);
  return {
    userId,
    workspaceId,
    membershipId,
    role,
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

function callerFor(account: Account) {
  return createCaller(account.context);
}

type ClientInput = z.input<typeof clientCreateInput>;
type ProjectInput = z.input<typeof projectCreateInput>;
type TaskInput = z.input<typeof taskCreateInput>;
type TagInput = z.input<typeof tagCreateInput>;

function clientInput(overrides: Partial<ClientInput> = {}): ClientInput {
  return {
    name: `Client ${randomUUID()}`,
    legalName: null,
    kind: "business",
    country: "IT",
    vatId: null,
    taxCode: null,
    email: null,
    phone: null,
    addressLine1: null,
    addressLine2: null,
    postalCode: null,
    city: null,
    province: null,
    pec: null,
    sdiCode: null,
    isWithholdingAgent: false,
    currency: "EUR",
    billingMode: "hourly",
    fixedAmount: null,
    hoursPerDay: null,
    halfDayMaxHours: null,
    roundingKind: "none",
    roundingMinutes: null,
    roundingDirection: null,
    roundingScope: "entry",
    paymentTermsDays: 30,
    notes: null,
    ...overrides,
  };
}

function projectInput(clientId: string, overrides: Partial<ProjectInput> = {}): ProjectInput {
  return {
    clientId,
    name: `Project ${randomUUID()}`,
    code: null,
    description: null,
    currency: "EUR",
    billingMode: "hourly",
    fixedAmount: null,
    hoursPerDay: null,
    halfDayMaxHours: null,
    roundingKind: "none",
    roundingMinutes: null,
    roundingDirection: null,
    roundingScope: "entry",
    isBillable: true,
    color: null,
    startsOn: null,
    endsOn: null,
    ...overrides,
  };
}

function taskInput(projectId: string, overrides: Partial<TaskInput> = {}): TaskInput {
  return {
    projectId,
    name: `Task ${randomUUID()}`,
    description: null,
    estimateSeconds: "7200",
    isBillable: true,
    position: 0,
    ...overrides,
  };
}

function tagInput(overrides: Partial<TagInput> = {}): TagInput {
  return { name: `Tag ${randomUUID()}`, color: null, ...overrides };
}

beforeAll(async () => {
  database = await createTestDatabase();

  const workspaceA = await createWorkspace("catalog-a");
  const workspaceB = await createWorkspace("catalog-b");

  ownerA = await createAccount(workspaceA, "owner", "owner-a");
  memberA = await createAccount(workspaceA, "member", "member-a");
  viewerA = await createAccount(workspaceA, "viewer", "viewer-a");
  ownerB = await createAccount(workspaceB, "owner", "owner-b");
});

afterAll(async () => {
  await database.drop();
});

describe("clients router", () => {
  it("creates, reads, lists, updates, archives, restores and deletes a client", async () => {
    const caller = callerFor(ownerA);
    const name = `Client ${randomUUID()}`;

    const created = await caller.clients.create(
      clientInput({
        name,
        billingMode: "fixed",
        fixedAmount: { amount: "1500.00", currency: "EUR" },
        hoursPerDay: "8",
      }),
    );
    expect(created).toMatchObject({ workspaceId: ownerA.workspaceId, name });
    expect(created.fixedAmount).toEqual({ amount: "1500.00", currency: "EUR" });
    expect(created.hoursPerDay).toBe("8.0000");

    await expect(caller.clients.get({ id: created.id })).resolves.toEqual(created);
    const listed = await caller.clients.list({ query: name });
    expect(listed.items.map((row) => row.id)).toEqual([created.id]);

    const updated = await caller.clients.update({ id: created.id, name: `${name} updated` });
    expect(updated.name).toBe(`${name} updated`);

    const archived = await caller.clients.archive({ id: created.id });
    expect(archived.archivedAt).not.toBeNull();
    expect((await caller.clients.list({ query: name })).items).toHaveLength(0);
    expect((await caller.clients.list({ query: name, includeArchived: true })).items).toHaveLength(
      1,
    );

    const restored = await caller.clients.restore({ id: created.id });
    expect(restored.archivedAt).toBeNull();

    await caller.clients.delete({ id: created.id });
    await expect(caller.clients.get({ id: created.id })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });

  it("lets viewers read but not mutate, and members not delete clients", async () => {
    const viewer = callerFor(viewerA);
    const member = callerFor(memberA);
    const owner = callerFor(ownerA);

    const created = await owner.clients.create(clientInput());
    await expect(viewer.clients.list({ query: created.name })).resolves.toMatchObject({
      items: [expect.objectContaining({ id: created.id })],
    });
    await expect(viewer.clients.create(clientInput())).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(
      viewer.clients.update({ id: created.id, name: "viewer change" }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(viewer.clients.delete({ id: created.id })).rejects.toMatchObject({
      code: "FORBIDDEN",
    });

    await expect(member.clients.delete({ id: created.id })).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await expect(owner.clients.get({ id: created.id })).resolves.toMatchObject({ id: created.id });
  });

  it("isolates clients by workspace", async () => {
    const foreign = await callerFor(ownerB).clients.create(clientInput());
    const caller = callerFor(ownerA);

    expect((await caller.clients.list({ query: foreign.name })).items).toHaveLength(0);
    await expect(caller.clients.get({ id: foreign.id })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    await expect(
      caller.clients.update({ id: foreign.id, name: "stolen client" }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(caller.clients.archive({ id: foreign.id })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    await expect(caller.clients.restore({ id: foreign.id })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    await expect(caller.clients.delete({ id: foreign.id })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    await expect(callerFor(ownerB).clients.get({ id: foreign.id })).resolves.toMatchObject({
      id: foreign.id,
    });
  });
});

describe("projects router", () => {
  it("creates, reads, lists, updates, archives, restores and deletes a project", async () => {
    const caller = callerFor(ownerA);
    const client = await caller.clients.create(clientInput());
    const name = `Project ${randomUUID()}`;

    const created = await caller.projects.create(
      projectInput(client.id, {
        name,
        billingMode: "fixed",
        fixedAmount: { amount: "900.00", currency: "EUR" },
        startsOn: "2026-01-01",
        endsOn: "2026-12-31",
      }),
    );
    expect(created).toMatchObject({ workspaceId: ownerA.workspaceId, clientId: client.id, name });
    expect(created.fixedAmount).toEqual({ amount: "900.00", currency: "EUR" });

    await expect(caller.projects.get({ id: created.id })).resolves.toEqual(created);
    expect((await caller.projects.list({ clientId: client.id, query: name })).items).toHaveLength(
      1,
    );

    const updated = await caller.projects.update({ id: created.id, name: `${name} updated` });
    expect(updated.name).toBe(`${name} updated`);

    await caller.projects.archive({ id: created.id });
    expect((await caller.projects.list({ query: name })).items).toHaveLength(0);
    expect((await caller.projects.list({ query: name, includeArchived: true })).items).toHaveLength(
      1,
    );
    const restored = await caller.projects.restore({ id: created.id });
    expect(restored.archivedAt).toBeNull();

    await caller.projects.delete({ id: created.id });
    await expect(caller.projects.get({ id: created.id })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });

  it("rejects viewer mutations", async () => {
    const owner = callerFor(ownerA);
    const client = await owner.clients.create(clientInput());
    const project = await owner.projects.create(projectInput(client.id));

    const viewer = callerFor(viewerA);
    await expect(viewer.projects.list({ clientId: client.id })).resolves.toBeDefined();
    await expect(viewer.projects.create(projectInput(client.id))).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await expect(
      viewer.projects.update({ id: project.id, name: "viewer change" }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(viewer.projects.delete({ id: project.id })).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
  });

  it("isolates projects by workspace", async () => {
    const foreignOwner = callerFor(ownerB);
    const foreignClient = await foreignOwner.clients.create(clientInput());
    const foreign = await foreignOwner.projects.create(projectInput(foreignClient.id));
    const caller = callerFor(ownerA);

    expect((await caller.projects.list({ query: foreign.name })).items).toHaveLength(0);
    await expect(caller.projects.get({ id: foreign.id })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    await expect(
      caller.projects.update({ id: foreign.id, name: "stolen project" }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(caller.projects.archive({ id: foreign.id })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    await expect(caller.projects.restore({ id: foreign.id })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    await expect(caller.projects.delete({ id: foreign.id })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });
});

describe("tasks router", () => {
  it("creates, reads, lists, updates, archives, restores and deletes a task", async () => {
    const caller = callerFor(ownerA);
    const client = await caller.clients.create(clientInput());
    const project = await caller.projects.create(projectInput(client.id));
    const name = `Task ${randomUUID()}`;

    const created = await caller.tasks.create(
      taskInput(project.id, { name, estimateSeconds: "7200", position: 2 }),
    );
    expect(created).toMatchObject({
      workspaceId: ownerA.workspaceId,
      projectId: project.id,
      name,
      estimateSeconds: "7200",
      position: 2,
    });

    await expect(caller.tasks.get({ id: created.id })).resolves.toEqual(created);
    expect((await caller.tasks.list({ projectId: project.id, query: name })).items).toHaveLength(1);

    const updated = await caller.tasks.update({
      id: created.id,
      name: `${name} updated`,
      estimateSeconds: 3600,
    });
    expect(updated.name).toBe(`${name} updated`);
    expect(updated.estimateSeconds).toBe("3600");

    await caller.tasks.archive({ id: created.id });
    expect((await caller.tasks.list({ query: name })).items).toHaveLength(0);
    expect((await caller.tasks.list({ query: name, includeArchived: true })).items).toHaveLength(1);
    const restored = await caller.tasks.restore({ id: created.id });
    expect(restored.archivedAt).toBeNull();

    await caller.tasks.delete({ id: created.id });
    await expect(caller.tasks.get({ id: created.id })).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("rejects viewer mutations", async () => {
    const owner = callerFor(ownerA);
    const client = await owner.clients.create(clientInput());
    const project = await owner.projects.create(projectInput(client.id));
    const task = await owner.tasks.create(taskInput(project.id));

    const viewer = callerFor(viewerA);
    await expect(viewer.tasks.list({ projectId: project.id })).resolves.toBeDefined();
    await expect(viewer.tasks.create(taskInput(project.id))).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await expect(viewer.tasks.update({ id: task.id, name: "viewer change" })).rejects.toMatchObject(
      {
        code: "FORBIDDEN",
      },
    );
    await expect(viewer.tasks.delete({ id: task.id })).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("isolates tasks by workspace", async () => {
    const foreignOwner = callerFor(ownerB);
    const foreignClient = await foreignOwner.clients.create(clientInput());
    const foreignProject = await foreignOwner.projects.create(projectInput(foreignClient.id));
    const foreign = await foreignOwner.tasks.create(taskInput(foreignProject.id));
    const caller = callerFor(ownerA);

    expect((await caller.tasks.list({ query: foreign.name })).items).toHaveLength(0);
    await expect(caller.tasks.get({ id: foreign.id })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(
      caller.tasks.update({ id: foreign.id, name: "stolen task" }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(caller.tasks.archive({ id: foreign.id })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    await expect(caller.tasks.restore({ id: foreign.id })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    await expect(caller.tasks.delete({ id: foreign.id })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });
});

describe("tags router", () => {
  it("creates, reads, lists, updates, archives, restores and deletes a tag", async () => {
    const caller = callerFor(ownerA);
    const name = `Tag ${randomUUID()}`;

    const created = await caller.tags.create({ name, color: "blue" });
    expect(created).toMatchObject({ workspaceId: ownerA.workspaceId, name, color: "blue" });

    await expect(caller.tags.get({ id: created.id })).resolves.toEqual(created);
    expect((await caller.tags.list({ query: name })).items.map((row) => row.id)).toEqual([
      created.id,
    ]);

    const updated = await caller.tags.update({ id: created.id, name: `${name} updated` });
    expect(updated.name).toBe(`${name} updated`);

    await caller.tags.archive({ id: created.id });
    expect((await caller.tags.list({ query: name })).items).toHaveLength(0);
    expect((await caller.tags.list({ query: name, includeArchived: true })).items).toHaveLength(1);
    const restored = await caller.tags.restore({ id: created.id });
    expect(restored.archivedAt).toBeNull();

    await caller.tags.delete({ id: created.id });
    await expect(caller.tags.get({ id: created.id })).rejects.toMatchObject({ code: "NOT_FOUND" });
  });

  it("rejects viewer mutations", async () => {
    const owner = callerFor(ownerA);
    const tag = await owner.tags.create(tagInput());
    const viewer = callerFor(viewerA);

    await expect(viewer.tags.list({ query: tag.name })).resolves.toBeDefined();
    await expect(viewer.tags.create(tagInput())).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(viewer.tags.update({ id: tag.id, name: "viewer change" })).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    await expect(viewer.tags.delete({ id: tag.id })).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("isolates tags by workspace", async () => {
    const foreign = await callerFor(ownerB).tags.create(tagInput());
    const caller = callerFor(ownerA);

    expect((await caller.tags.list({ query: foreign.name })).items).toHaveLength(0);
    await expect(caller.tags.get({ id: foreign.id })).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(caller.tags.update({ id: foreign.id, name: "stolen tag" })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    await expect(caller.tags.archive({ id: foreign.id })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    await expect(caller.tags.restore({ id: foreign.id })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    await expect(caller.tags.delete({ id: foreign.id })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });
});
