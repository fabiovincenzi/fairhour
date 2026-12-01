import { randomUUID } from "node:crypto";
import { decimal, decimalEquals, money } from "@fairhour/money";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ClientsRepository, type Client } from "../src/repositories/clients.ts";
import { forWorkspace } from "../src/repositories/base.ts";
import type { New, WorkspaceContext } from "../src/repositories/context.ts";
import { ConflictError, ReferencedRowError } from "../src/repositories/errors.ts";
import { ProjectsRepository, type Project } from "../src/repositories/projects.ts";
import { TagsRepository, type Tag } from "../src/repositories/tags.ts";
import { TasksRepository, type Task } from "../src/repositories/tasks.ts";
import { createTestDatabase, type TestDatabase } from "./harness.ts";
import { describeTenantIsolation } from "./tenant-isolation.ts";

let database: TestDatabase;
let firstContext: WorkspaceContext;
let secondContext: WorkspaceContext;

function clientsIn(ctx: WorkspaceContext): ClientsRepository {
  return forWorkspace(database.db, ctx).repository(ClientsRepository);
}

function projectsIn(ctx: WorkspaceContext): ProjectsRepository {
  return forWorkspace(database.db, ctx).repository(ProjectsRepository);
}

function tasksIn(ctx: WorkspaceContext): TasksRepository {
  return forWorkspace(database.db, ctx).repository(TasksRepository);
}

function tagsIn(ctx: WorkspaceContext): TagsRepository {
  return forWorkspace(database.db, ctx).repository(TagsRepository);
}

function clientInput(overrides: Partial<New<Client>> = {}): New<Client> {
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

function projectInput(clientId: string, overrides: Partial<New<Project>> = {}): New<Project> {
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

function taskInput(projectId: string, overrides: Partial<New<Task>> = {}): New<Task> {
  return {
    projectId,
    name: `Task ${randomUUID()}`,
    description: null,
    estimateSeconds: null,
    isBillable: true,
    position: 0,
    ...overrides,
  };
}

function tagInput(overrides: Partial<New<Tag>> = {}): New<Tag> {
  return { name: `Tag ${randomUUID()}`, color: null, ...overrides };
}

async function createWorkspaceContext(label: string, userId: string): Promise<WorkspaceContext> {
  const slug = `${label}-${randomUUID().slice(0, 8)}`;
  const [workspace] = await database.sql<{ id: string }[]>`
    insert into workspaces (name, slug) values (${slug}, ${slug}) returning id
  `;
  if (workspace === undefined) throw new Error("workspace insert returned no row");

  const [membership] = await database.sql<{ id: string }[]>`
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

beforeAll(async () => {
  database = await createTestDatabase();

  const userId = randomUUID();
  await database.sql`
    insert into users (id, name, email)
    values (${userId}, 'Catalog User', ${`${userId}@example.com`})
  `;

  firstContext = await createWorkspaceContext("catalog-a", userId);
  secondContext = await createWorkspaceContext("catalog-b", userId);
});

afterAll(async () => {
  await database.drop();
});

describe("ClientsRepository", () => {
  describeTenantIsolation<Client>({
    name: "clients",
    setup: async () => {
      const secondRepository = clientsIn(secondContext);
      const foreign = await secondRepository.create(clientInput());
      const firstRepository = clientsIn(firstContext);

      return {
        foreignId: foreign.id,
        get: (id: string) => firstRepository.get(id),
        update: (id: string) => firstRepository.update(id, { name: "stolen client" }),
        remove: (id: string) => firstRepository.delete(id),
        readForeign: () => secondRepository.get(foreign.id),
      };
    },
  });

  it("creates and reads a client with money and decimal fields", async () => {
    const repository = clientsIn(firstContext);
    const created = await repository.create(
      clientInput({
        name: `Fixed ${randomUUID()}`,
        billingMode: "fixed",
        currency: "EUR",
        fixedAmount: money(150000n, "EUR"),
        hoursPerDay: decimal("8"),
        halfDayMaxHours: decimal("4"),
        roundingKind: "step",
        roundingMinutes: 15,
        roundingDirection: "nearest",
        roundingScope: "line",
      }),
    );

    expect(created.billingMode).toBe("fixed");
    expect(created.fixedAmount).toEqual(money(150000n, "EUR"));
    expect(created.roundingKind).toBe("step");
    expect(created.roundingMinutes).toBe(15);
    expect(created.roundingDirection).toBe("nearest");
    expect(created.roundingScope).toBe("line");
    expect(created.hoursPerDay).not.toBeNull();
    expect(created.hoursPerDay !== null && decimalEquals(created.hoursPerDay, decimal("8"))).toBe(
      true,
    );
    expect(created.createdBy).toBe(firstContext.userId);

    expect(await repository.get(created.id)).toEqual(created);
  });

  it("rejects a fixed client without a fixed amount", async () => {
    await expect(
      clientsIn(firstContext).create(clientInput({ billingMode: "fixed", fixedAmount: null })),
    ).rejects.toThrow(/fixed amount/i);
  });

  it("updates billing mode, rounding and currency", async () => {
    const repository = clientsIn(firstContext);
    const created = await repository.create(clientInput());

    const updated = await repository.update(created.id, {
      name: "Updated client",
      currency: "USD",
      billingMode: "fixed",
      fixedAmount: money(200000n, "USD"),
      roundingKind: "step",
      roundingMinutes: 30,
      roundingDirection: "up",
      roundingScope: "line",
      paymentTermsDays: 45,
    });

    expect(updated).toMatchObject({
      name: "Updated client",
      currency: "USD",
      billingMode: "fixed",
      roundingKind: "step",
      roundingMinutes: 30,
      roundingDirection: "up",
      roundingScope: "line",
      paymentTermsDays: 45,
    });
    expect(updated.fixedAmount).toEqual(money(200000n, "USD"));
  });

  it("hides archived clients from the default listing", async () => {
    const repository = clientsIn(firstContext);
    const prefix = `Archived ${randomUUID()}`;
    const created = await repository.create(clientInput({ name: prefix }));

    expect((await repository.list({ query: prefix })).items.map((row) => row.id)).toContain(
      created.id,
    );

    await repository.archive(created.id);
    expect((await repository.list({ query: prefix })).items).toHaveLength(0);
    expect(
      (await repository.list({ query: prefix, includeArchived: true })).items.map((row) => row.id),
    ).toContain(created.id);

    await repository.restore(created.id);
    expect((await repository.list({ query: prefix })).items.map((row) => row.id)).toContain(
      created.id,
    );
  });

  it("paginates clients with an opaque cursor", async () => {
    const repository = clientsIn(firstContext);
    const prefix = `page-${randomUUID()}`;
    for (const suffix of ["a", "b", "c"]) {
      await repository.create(clientInput({ name: `${prefix}-${suffix}` }));
    }

    const firstPage = await repository.list({ query: prefix, limit: 2 });
    expect(firstPage.items.map((row) => row.name)).toEqual([`${prefix}-a`, `${prefix}-b`]);
    expect(firstPage.nextCursor).not.toBeNull();

    const secondPage = await repository.list({
      query: prefix,
      limit: 2,
      cursor: firstPage.nextCursor ?? "",
    });
    expect(secondPage.items.map((row) => row.name)).toEqual([`${prefix}-c`]);
    expect(secondPage.nextCursor).toBeNull();
  });

  it("refuses to delete a client referenced by a project", async () => {
    const repository = clientsIn(firstContext);
    const created = await repository.create(clientInput());
    const project = await projectsIn(firstContext).create(projectInput(created.id));

    await expect(repository.delete(created.id)).rejects.toBeInstanceOf(ReferencedRowError);

    await projectsIn(firstContext).delete(project.id);
    await repository.delete(created.id);
    expect(await repository.get(created.id)).toBeNull();
  });

  it("rejects a duplicate active name and allows reuse after archive", async () => {
    const repository = clientsIn(firstContext);
    const name = `Duplicate ${randomUUID()}`;

    const first = await repository.create(clientInput({ name }));
    await expect(repository.create(clientInput({ name }))).rejects.toBeInstanceOf(ConflictError);

    await repository.archive(first.id);
    const reused = await repository.create(clientInput({ name }));
    expect(reused.name).toBe(name);
  });
});

describe("ProjectsRepository", () => {
  describeTenantIsolation<Project>({
    name: "projects",
    setup: async () => {
      const foreignClient = await clientsIn(secondContext).create(clientInput());
      const secondRepository = projectsIn(secondContext);
      const foreign = await secondRepository.create(projectInput(foreignClient.id));
      const firstRepository = projectsIn(firstContext);

      return {
        foreignId: foreign.id,
        get: (id: string) => firstRepository.get(id),
        update: (id: string) => firstRepository.update(id, { name: "stolen project" }),
        remove: (id: string) => firstRepository.delete(id),
        readForeign: () => secondRepository.get(foreign.id),
      };
    },
  });

  it("creates a day-rate project with its billing defaults", async () => {
    const client = await clientsIn(firstContext).create(clientInput());
    const repository = projectsIn(firstContext);
    const name = `Day ${randomUUID()}`;

    const created = await repository.create(
      projectInput(client.id, {
        name,
        code: "DAY-1",
        billingMode: "day-rate",
        hoursPerDay: decimal("7.5"),
        halfDayMaxHours: decimal("4"),
        roundingKind: "step",
        roundingMinutes: 6,
        roundingDirection: "up",
        roundingScope: "entry",
        isBillable: false,
        startsOn: "2026-01-01",
        endsOn: "2026-12-31",
      }),
    );

    expect(created.clientId).toBe(client.id);
    expect(created.billingMode).toBe("day-rate");
    expect(created.hoursPerDay).not.toBeNull();
    expect(created.hoursPerDay !== null && decimalEquals(created.hoursPerDay, decimal("7.5"))).toBe(
      true,
    );
    expect(
      created.halfDayMaxHours !== null && decimalEquals(created.halfDayMaxHours, decimal("4")),
    ).toBe(true);
    expect(created.isBillable).toBe(false);
    expect(created.startsOn).toBe("2026-01-01");
    expect(created.endsOn).toBe("2026-12-31");
    expect(await repository.get(created.id)).toEqual(created);
  });

  it("lists projects by client and hides archived ones", async () => {
    const client = await clientsIn(firstContext).create(clientInput());
    const repository = projectsIn(firstContext);
    const prefix = `List ${randomUUID()}`;
    const first = await repository.create(projectInput(client.id, { name: `${prefix}-a` }));
    const second = await repository.create(projectInput(client.id, { name: `${prefix}-b` }));

    const listed = await repository.list({ clientId: client.id, query: prefix });
    expect(listed.items).toHaveLength(2);
    expect(listed.items.map((row) => row.id)).toEqual(
      expect.arrayContaining([first.id, second.id]),
    );

    await repository.archive(first.id);
    const active = await repository.list({ clientId: client.id, query: prefix });
    expect(active.items.map((row) => row.id)).toEqual([second.id]);

    const withArchived = await repository.list({
      clientId: client.id,
      query: prefix,
      includeArchived: true,
    });
    expect(withArchived.items).toHaveLength(2);
  });

  it("updates billing mode, amount and dates", async () => {
    const client = await clientsIn(firstContext).create(clientInput());
    const repository = projectsIn(firstContext);
    const created = await repository.create(projectInput(client.id));

    const updated = await repository.update(created.id, {
      billingMode: "fixed",
      fixedAmount: money(90000n, "EUR"),
      startsOn: "2026-02-01",
      endsOn: "2026-06-30",
      isBillable: false,
    });

    expect(updated.billingMode).toBe("fixed");
    expect(updated.fixedAmount).toEqual(money(90000n, "EUR"));
    expect(updated.startsOn).toBe("2026-02-01");
    expect(updated.endsOn).toBe("2026-06-30");
    expect(updated.isBillable).toBe(false);
  });

  it("refuses to delete a project referenced by a task", async () => {
    const client = await clientsIn(firstContext).create(clientInput());
    const repository = projectsIn(firstContext);
    const project = await repository.create(projectInput(client.id));
    const task = await tasksIn(firstContext).create(taskInput(project.id));

    await expect(repository.delete(project.id)).rejects.toBeInstanceOf(ReferencedRowError);

    await tasksIn(firstContext).delete(task.id);
    await repository.delete(project.id);
    expect(await repository.get(project.id)).toBeNull();
  });

  it("cannot create a project for another workspace's client", async () => {
    const foreignClient = await clientsIn(secondContext).create(clientInput());

    await expect(
      projectsIn(firstContext).create(projectInput(foreignClient.id)),
    ).rejects.toBeInstanceOf(ReferencedRowError);
  });

  it("rejects a new project for an archived client", async () => {
    const clients = clientsIn(firstContext);
    const client = await clients.create(clientInput());
    await clients.archive(client.id);

    await expect(projectsIn(firstContext).create(projectInput(client.id))).rejects.toBeInstanceOf(
      ReferencedRowError,
    );

    await clients.restore(client.id);
    const restored = await projectsIn(firstContext).create(projectInput(client.id));
    expect(restored.clientId).toBe(client.id);
  });
});

describe("TasksRepository", () => {
  describeTenantIsolation<Task>({
    name: "tasks",
    setup: async () => {
      const foreignClient = await clientsIn(secondContext).create(clientInput());
      const foreignProject = await projectsIn(secondContext).create(projectInput(foreignClient.id));
      const secondRepository = tasksIn(secondContext);
      const foreign = await secondRepository.create(taskInput(foreignProject.id));
      const firstRepository = tasksIn(firstContext);

      return {
        foreignId: foreign.id,
        get: (id: string) => firstRepository.get(id),
        update: (id: string) => firstRepository.update(id, { name: "stolen task" }),
        remove: (id: string) => firstRepository.delete(id),
        readForeign: () => secondRepository.get(foreign.id),
      };
    },
  });

  it("creates, reads and updates a task", async () => {
    const client = await clientsIn(firstContext).create(clientInput());
    const project = await projectsIn(firstContext).create(projectInput(client.id));
    const repository = tasksIn(firstContext);

    const created = await repository.create(
      taskInput(project.id, { name: "Design", estimateSeconds: 7200n, position: 2 }),
    );

    expect(created.estimateSeconds).toBe(7200n);
    expect(created.position).toBe(2);
    expect(await repository.get(created.id)).toEqual(created);

    const updated = await repository.update(created.id, {
      name: "Design v2",
      estimateSeconds: 3600n,
      isBillable: false,
    });

    expect(updated.name).toBe("Design v2");
    expect(updated.estimateSeconds).toBe(3600n);
    expect(updated.isBillable).toBe(false);
  });

  it("lists tasks by project in position order and hides archived ones", async () => {
    const client = await clientsIn(firstContext).create(clientInput());
    const project = await projectsIn(firstContext).create(projectInput(client.id));
    const repository = tasksIn(firstContext);
    const prefix = `Order ${randomUUID()}`;

    const second = await repository.create(
      taskInput(project.id, { name: `${prefix}-second`, position: 1 }),
    );
    const first = await repository.create(
      taskInput(project.id, { name: `${prefix}-first`, position: 0 }),
    );

    const listed = await repository.list({ projectId: project.id, query: prefix });
    expect(listed.items.map((row) => row.id)).toEqual([first.id, second.id]);

    await repository.archive(first.id);
    const active = await repository.list({ projectId: project.id, query: prefix });
    expect(active.items.map((row) => row.id)).toEqual([second.id]);

    const withArchived = await repository.list({
      projectId: project.id,
      query: prefix,
      includeArchived: true,
    });
    expect(withArchived.items).toHaveLength(2);
  });

  it("reorders the tasks of a project in one transaction", async () => {
    const client = await clientsIn(firstContext).create(clientInput());
    const project = await projectsIn(firstContext).create(projectInput(client.id));
    const repository = tasksIn(firstContext);
    const prefix = `Reorder ${randomUUID()}`;

    const first = await repository.create(
      taskInput(project.id, { name: `${prefix}-a`, position: 0 }),
    );
    const second = await repository.create(
      taskInput(project.id, { name: `${prefix}-b`, position: 1 }),
    );

    const reordered = await repository.reorder(project.id, [second.id, first.id]);
    expect(reordered.map((row) => row.id)).toEqual([second.id, first.id]);
    expect(reordered.map((row) => row.position)).toEqual([0, 1]);

    const listed = await repository.list({ projectId: project.id, query: prefix });
    expect(listed.items.map((row) => row.id)).toEqual([second.id, first.id]);
  });

  it("cannot create a task for another workspace's project", async () => {
    const foreignClient = await clientsIn(secondContext).create(clientInput());
    const foreignProject = await projectsIn(secondContext).create(projectInput(foreignClient.id));

    await expect(tasksIn(firstContext).create(taskInput(foreignProject.id))).rejects.toBeInstanceOf(
      ReferencedRowError,
    );
  });

  it("rejects a new task for an archived project", async () => {
    const client = await clientsIn(firstContext).create(clientInput());
    const projects = projectsIn(firstContext);
    const project = await projects.create(projectInput(client.id));
    await projects.archive(project.id);

    await expect(tasksIn(firstContext).create(taskInput(project.id))).rejects.toBeInstanceOf(
      ReferencedRowError,
    );

    await projects.restore(project.id);
    const restored = await tasksIn(firstContext).create(taskInput(project.id));
    expect(restored.projectId).toBe(project.id);
  });
});

describe("TagsRepository", () => {
  describeTenantIsolation<Tag>({
    name: "tags",
    setup: async () => {
      const secondRepository = tagsIn(secondContext);
      const foreign = await secondRepository.create(tagInput());
      const firstRepository = tagsIn(firstContext);

      return {
        foreignId: foreign.id,
        get: (id: string) => firstRepository.get(id),
        update: (id: string) => firstRepository.update(id, { name: "stolen tag" }),
        remove: (id: string) => firstRepository.delete(id),
        readForeign: () => secondRepository.get(foreign.id),
      };
    },
  });

  it("creates, updates and lists tags", async () => {
    const repository = tagsIn(firstContext);
    const prefix = `Tag ${randomUUID()}`;

    const created = await repository.create(tagInput({ name: `${prefix}-one`, color: "blue" }));
    expect(created.color).toBe("blue");

    const updated = await repository.update(created.id, {
      name: `${prefix}-renamed`,
      color: "green",
    });
    expect(updated.name).toBe(`${prefix}-renamed`);
    expect(updated.color).toBe("green");

    const listed = await repository.list({ query: prefix });
    expect(listed.items.map((row) => row.id)).toEqual([created.id]);
  });

  it("hides archived tags from the default listing", async () => {
    const repository = tagsIn(firstContext);
    const prefix = `ArchivedTag ${randomUUID()}`;
    const created = await repository.create(tagInput({ name: prefix }));

    await repository.archive(created.id);
    expect((await repository.list({ query: prefix })).items).toHaveLength(0);
    expect((await repository.list({ query: prefix, includeArchived: true })).items).toHaveLength(1);

    await repository.restore(created.id);
    expect((await repository.list({ query: prefix })).items).toHaveLength(1);
  });

  it("rejects a duplicate tag name and allows reuse after archive", async () => {
    const repository = tagsIn(firstContext);
    const name = `DupTag ${randomUUID()}`;

    const first = await repository.create(tagInput({ name }));
    await expect(repository.create(tagInput({ name }))).rejects.toBeInstanceOf(ConflictError);

    await repository.archive(first.id);
    const reused = await repository.create(tagInput({ name }));
    expect(reused.name).toBe(name);
  });
});
