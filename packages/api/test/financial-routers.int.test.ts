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

async function createFixtures(workspaceId: string): Promise<WorkspaceFixtures> {
  const clientId = await createClient(workspaceId);
  const projectId = await createProject(workspaceId, clientId);
  const taskId = await createTask(workspaceId, projectId);
  return { clientId, projectId, taskId };
}

function callerFor(account: Account) {
  return createCaller(account.context);
}

interface ExpenseInput {
  clientId: string | null;
  projectId: string | null;
  taskId: string | null;
  kind: "expense" | "reimbursement" | "goods" | "mileage";
  spentOn: string;
  description: string;
  quantity: string;
  unit: "item" | "km";
  unitPrice: { amount: string; currency: string };
  amount: { amount: string; currency: string };
  billable: boolean;
  notes: string | null;
}

function expenseInput(
  fixtures: WorkspaceFixtures,
  overrides: Partial<ExpenseInput> = {},
): ExpenseInput {
  return {
    clientId: fixtures.clientId,
    projectId: fixtures.projectId,
    taskId: null,
    kind: "expense",
    spentOn: "2026-02-01",
    description: `Expense ${randomUUID()}`,
    quantity: "1",
    unit: "item",
    unitPrice: { amount: "10.00", currency: "EUR" },
    amount: { amount: "10.00", currency: "EUR" },
    billable: true,
    notes: null,
    ...overrides,
  };
}

beforeAll(async () => {
  database = await createTestDatabase();

  const workspaceA = await createWorkspace("financial-a");
  const workspaceB = await createWorkspace("financial-b");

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

describe("rates router", () => {
  it("reports the level each rate was inherited from", async () => {
    const caller = callerFor(ownerA);
    const { clientId, projectId, taskId } = fixturesA;

    await caller.rates.set({ scope: "workspace", unit: "hour", amount: "50", currency: "EUR" });
    await caller.rates.set({
      scope: "client",
      clientId,
      unit: "hour",
      amount: "60",
      currency: "EUR",
    });
    const projectRate = await caller.rates.set({
      scope: "project",
      projectId,
      unit: "hour",
      amount: "70",
      currency: "EUR",
    });
    const taskRate = await caller.rates.set({
      scope: "task",
      taskId,
      unit: "hour",
      amount: "80",
      currency: "EUR",
    });

    await expect(
      caller.rates.resolve({ clientId, projectId, taskId, unit: "hour" }),
    ).resolves.toMatchObject({
      source: "task",
      rate: { amount: "80.00000000", currency: "EUR" },
    });

    await caller.rates.archive({ id: taskRate.id });
    await expect(
      caller.rates.resolve({ clientId, projectId, taskId, unit: "hour" }),
    ).resolves.toMatchObject({
      source: "project",
      rate: { amount: "70.00000000", currency: "EUR" },
    });

    await caller.rates.archive({ id: projectRate.id });
    await expect(
      caller.rates.resolve({ clientId, projectId, unit: "hour" }),
    ).resolves.toMatchObject({
      source: "client",
      rate: { amount: "60.00000000", currency: "EUR" },
    });

    const clientRate = (await caller.rates.list({ scope: "client", includeArchived: false })).find(
      (rate) => rate.clientId === clientId,
    );
    if (clientRate === undefined) throw new Error("client rate was not listed");
    await caller.rates.archive({ id: clientRate.id });
    await expect(caller.rates.resolve({ clientId, unit: "hour" })).resolves.toMatchObject({
      source: "workspace",
      rate: { amount: "50.00000000", currency: "EUR" },
    });
  });

  it("converts a rate with an explicit exchange rate and reports where it came from", async () => {
    const caller = callerFor(ownerA);

    await caller.rates.set({ scope: "workspace", unit: "day", amount: "420", currency: "EUR" });

    await expect(
      caller.rates.resolve({
        clientId: fixturesA.clientId,
        unit: "day",
        currency: "USD",
        exchangeRates: [{ from: "EUR", rate: "1.1" }],
      }),
    ).resolves.toMatchObject({
      source: "workspace",
      rate: { amount: "462.000000000", currency: "USD" },
      converted: { from: { amount: "420.00000000", currency: "EUR" }, exchangeRate: "1.1" },
    });
  });

  it("rejects viewers changing rates and isolates rates by workspace", async () => {
    const owner = callerFor(ownerA);
    const foreign = await callerFor(ownerB).rates.set({
      scope: "workspace",
      unit: "hour",
      amount: "99",
      currency: "EUR",
    });

    await expect(
      callerFor(viewerA).rates.set({
        scope: "workspace",
        unit: "hour",
        amount: "1",
        currency: "EUR",
      }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });

    expect((await owner.rates.list()).some((rate) => rate.id === foreign.id)).toBe(false);
    await expect(owner.rates.get({ id: foreign.id })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    await expect(owner.rates.delete({ id: foreign.id })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });
});

describe("budgets router", () => {
  it("upserts budgets and reports burn and crossed thresholds", async () => {
    const caller = callerFor(ownerA);
    const { projectId } = fixturesA;

    const hours = await caller.budgets.upsert({
      projectId,
      kind: "hours",
      seconds: "36000",
      thresholds: ["0.8", "1"],
    });
    expect(hours).toMatchObject({ kind: "hours", seconds: "36000", amount: null });
    expect(hours.thresholds).toEqual(["0.8000", "1.0000"]);

    await expect(
      caller.budgets.status({ id: hours.id, consumedSeconds: "30000" }),
    ).resolves.toEqual({
      kind: "hours",
      budget: "36000",
      consumed: "30000",
      remaining: "6000",
      ratio: "0.8333",
      crossed: ["0.8000"],
    });

    const amountProject = await createProject(ownerA.workspaceId, fixturesA.clientId);
    const amount = await caller.budgets.upsert({
      projectId: amountProject,
      kind: "amount",
      amount: { amount: "2500.00", currency: "EUR" },
      thresholds: ["0.5", "1"],
    });
    await expect(
      caller.budgets.status({
        id: amount.id,
        consumedAmount: { amount: "2600.00", currency: "EUR" },
      }),
    ).resolves.toEqual({
      kind: "amount",
      budget: { amount: "2500.00", currency: "EUR" },
      consumed: { amount: "2600.00", currency: "EUR" },
      remaining: { amount: "-100.00", currency: "EUR" },
      ratio: "1.0400",
      crossed: ["0.5000", "1.0000"],
    });

    await expect(caller.budgets.status({ id: hours.id })).rejects.toMatchObject({
      code: "BAD_REQUEST",
    });
    await expect(caller.budgets.forProject({ projectId })).resolves.toMatchObject({
      id: hours.id,
    });
  });

  it("rejects viewer mutations and isolates budgets by workspace", async () => {
    const foreign = await callerFor(ownerB).budgets.upsert({
      projectId: fixturesB.projectId,
      kind: "hours",
      seconds: "1000",
    });
    const caller = callerFor(ownerA);

    await expect(
      callerFor(viewerA).budgets.upsert({
        projectId: fixturesA.projectId,
        kind: "hours",
        seconds: "1000",
      }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });

    expect((await caller.budgets.list()).some((budget) => budget.id === foreign.id)).toBe(false);
    expect(
      (await caller.budgets.list({ projectId: fixturesB.projectId })).some(
        (budget) => budget.id === foreign.id,
      ),
    ).toBe(false);
    await expect(caller.budgets.get({ id: foreign.id })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    await expect(caller.budgets.delete({ id: foreign.id })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });
});

describe("expenses router", () => {
  it("creates, reads, lists, updates, archives, restores and deletes an expense", async () => {
    const caller = callerFor(ownerA);
    const description = `Expense ${randomUUID()}`;

    const created = await caller.expenses.create(expenseInput(fixturesA, { description }));
    expect(created).toMatchObject({
      workspaceId: ownerA.workspaceId,
      projectId: fixturesA.projectId,
      description,
      quantity: "1.00000000",
      unitPrice: { amount: "10.00000000", currency: "EUR" },
      amount: { amount: "10.00", currency: "EUR" },
    });

    await expect(caller.expenses.get({ id: created.id })).resolves.toEqual(created);
    const listed = await caller.expenses.list({ projectId: fixturesA.projectId });
    expect(listed.items.map((row) => row.id)).toContain(created.id);

    const updated = await caller.expenses.update({
      id: created.id,
      description: `${description} updated`,
      amount: { amount: "12.00", currency: "EUR" },
    });
    expect(updated).toMatchObject({
      description: `${description} updated`,
      amount: { amount: "12.00", currency: "EUR" },
    });

    await caller.expenses.archive({ id: created.id });
    expect(
      (await caller.expenses.list({ projectId: fixturesA.projectId })).items,
    ).not.toContainEqual(expect.objectContaining({ id: created.id }));
    const restored = await caller.expenses.restore({ id: created.id });
    expect(restored.archivedAt).toBeNull();

    await caller.expenses.delete({ id: created.id });
    await expect(caller.expenses.get({ id: created.id })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });

  it("lets members track expenses but not delete them", async () => {
    const member = callerFor(memberA);
    const created = await member.expenses.create(expenseInput(fixturesA));

    await expect(callerFor(viewerA).expenses.create(expenseInput(fixturesA))).rejects.toMatchObject(
      { code: "FORBIDDEN" },
    );
    await expect(member.expenses.delete({ id: created.id })).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
  });

  it("isolates expenses by workspace", async () => {
    const foreign = await callerFor(ownerB).expenses.create(expenseInput(fixturesB));
    const caller = callerFor(ownerA);

    expect((await caller.expenses.list()).items.some((row) => row.id === foreign.id)).toBe(false);
    await expect(caller.expenses.get({ id: foreign.id })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    await expect(
      caller.expenses.update({ id: foreign.id, description: "stolen expense" }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(caller.expenses.archive({ id: foreign.id })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    await expect(caller.expenses.restore({ id: foreign.id })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    await expect(caller.expenses.delete({ id: foreign.id })).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
  });
});
