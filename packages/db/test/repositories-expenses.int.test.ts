import {
  decimal,
  decimalEquals,
  decimalToString,
  money,
  price,
  type Decimal,
  type Money,
  type Price,
} from "@fairhour/money";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { forWorkspace } from "../src/repositories/base.ts";
import type { WorkspaceContext, New } from "../src/repositories/context.ts";
import { ExpensesRepository, type Expense } from "../src/repositories/expenses.ts";
import { createTestDatabase, type TestDatabase } from "./harness.ts";
import {
  createClient,
  createMembership,
  createProject,
  createTask,
  createUser,
  createWorkspace,
} from "./repository-fixtures.ts";
import { describeTenantIsolation } from "./tenant-isolation.ts";

let database: TestDatabase;
let context: WorkspaceContext;
let secondContext: WorkspaceContext;
let clientId: string;
let projectId: string;
let taskId: string;

beforeAll(async () => {
  database = await createTestDatabase();
  const userId = await createUser(database);
  const workspaceId = await createWorkspace(database, "expenses");
  const secondWorkspaceId = await createWorkspace(database, "expenses-other");
  context = await createMembership(database, workspaceId, userId);
  secondContext = await createMembership(database, secondWorkspaceId, userId);
  clientId = await createClient(database, workspaceId);
  projectId = await createProject(database, workspaceId, clientId);
  taskId = await createTask(database, workspaceId, projectId);
});

afterAll(async () => {
  await database.drop();
});

function repository(workspace: WorkspaceContext = context): ExpensesRepository {
  return forWorkspace(database.db, workspace).repository(ExpensesRepository);
}

function expenseInput(overrides: Partial<New<Expense>> = {}): New<Expense> {
  return {
    clientId,
    projectId,
    taskId: null,
    kind: "expense",
    spentOn: "2026-01-01",
    description: `Expense ${randomUUID()}`,
    quantity: decimal("1"),
    unit: "item",
    unitPrice: price("10", "EUR"),
    amount: money(1000n, "EUR"),
    billable: true,
    notes: null,
    ...overrides,
  };
}

interface ExtraDetails {
  readonly quantity?: Decimal;
  readonly unitPrice?: Price;
  readonly amount?: Money;
}

function createExtra(
  expenses: ExpensesRepository,
  overrides: Partial<New<Expense>> & ExtraDetails = {},
): Promise<Expense> {
  const { quantity, unitPrice, amount, ...rest } = overrides;
  return expenses.create(
    expenseInput({
      ...rest,
      ...(quantity === undefined ? {} : { quantity }),
      ...(unitPrice === undefined ? {} : { unitPrice }),
      ...(amount === undefined ? {} : { amount }),
    }),
  );
}

describeTenantIsolation({
  name: "expenses",
  setup: async () => {
    const secondRepository = repository(secondContext);
    const foreign = await secondRepository.create(
      expenseInput({
        clientId: null,
        projectId: null,
        description: `Foreign ${randomUUID()}`,
      }),
    );
    const firstRepository = repository();
    return {
      foreignId: foreign.id,
      get: (id: string) => firstRepository.get(id),
      update: (id: string) => firstRepository.update(id, { description: `Stolen ${randomUUID()}` }),
      remove: (id: string) => firstRepository.delete(id),
      readForeign: () => secondRepository.get(foreign.id),
    };
  },
});

describe("expenses repository", () => {
  it("round-trips quantity, unit price and money exactly", async () => {
    const expenses = repository();
    const created = await createExtra(expenses, {
      taskId,
      quantity: decimal("2.5"),
      unitPrice: price("10.25", "EUR"),
      amount: money(2563n, "EUR"),
      notes: "train",
    });

    expect(created.amount).toEqual({ amount: 2563n, currency: "EUR" });
    expect(decimalToString(created.quantity)).toBe("2.50000000");
    expect(decimalToString(created.unitPrice.amount)).toBe("10.25000000");
    expect(created.notes).toBe("train");
    expect(await expenses.get(created.id)).toEqual(created);
  });

  it("maps expenses and mileage to ExtraLine values in the requested order", async () => {
    const expenses = repository();
    const expense = await createExtra(expenses, {
      description: "Hotel",
      quantity: decimal("1"),
      unitPrice: price("120", "EUR"),
      amount: money(12_000n, "EUR"),
    });
    const mileage = await createExtra(expenses, {
      kind: "mileage",
      unit: "km",
      description: "Site visit",
      quantity: decimal("120.5"),
      unitPrice: price("0.4253", "EUR"),
      amount: money(5125n, "EUR"),
    });

    const lines = await expenses.toExtraLines([mileage.id, expense.id]);
    expect(lines).toEqual([
      {
        kind: "mileage",
        id: mileage.id,
        description: "Site visit",
        kilometres: decimal("120.50000000"),
        ratePerKm: { amount: decimal("0.42530000"), currency: "EUR" },
      },
      {
        kind: "expense",
        id: expense.id,
        description: "Hotel",
        quantity: decimal("1.00000000"),
        unitPrice: { amount: decimal("120.00000000"), currency: "EUR" },
      },
    ]);
    expect(await expenses.toExtraLines([])).toEqual([]);
  });

  it("lists by project and date range with a stable cursor", async () => {
    const expenses = repository();
    const listProjectId = await createProject(database, context.workspaceId, clientId);
    for (const spentOn of ["2026-01-01", "2026-01-02", "2026-01-03"]) {
      await createExtra(expenses, {
        projectId: listProjectId,
        spentOn,
        description: `Dated ${spentOn}`,
      });
    }

    const firstPage = await expenses.list({ projectId: listProjectId, limit: 2 });
    expect(firstPage.items.map((item) => item.spentOn)).toEqual(["2026-01-03", "2026-01-02"]);
    expect(firstPage.nextCursor).not.toBeNull();

    const secondPage = await expenses.list({
      projectId: listProjectId,
      limit: 2,
      cursor: firstPage.nextCursor ?? "",
    });
    expect(secondPage.items.map((item) => item.spentOn)).toEqual(["2026-01-01"]);
    expect(secondPage.nextCursor).toBeNull();

    const onlySecond = await expenses.list({
      projectId: listProjectId,
      from: "2026-01-02",
      to: "2026-01-02",
    });
    expect(onlySecond.items).toHaveLength(1);
    expect(onlySecond.items[0]?.spentOn).toBe("2026-01-02");
  });

  it("updates a patch and keeps the other columns", async () => {
    const expenses = repository();
    const created = await createExtra(expenses, {
      kind: "goods",
      description: "Original",
      quantity: decimal("2"),
      unitPrice: price("5", "EUR"),
      amount: money(1000n, "EUR"),
    });

    const updated = await expenses.update(created.id, {
      description: "Updated",
      amount: money(2000n, "EUR"),
    });
    expect(updated.id).toBe(created.id);
    expect(updated.description).toBe("Updated");
    expect(updated.amount).toEqual({ amount: 2000n, currency: "EUR" });
    expect(decimalEquals(updated.quantity, decimal("2"))).toBe(true);
  });

  it("archives and restores expenses", async () => {
    const expenses = repository();
    const created = await createExtra(expenses, { description: "Archivable" });

    await expenses.archive(created.id);
    expect(await expenses.get(created.id)).toMatchObject({ id: created.id });
    expect((await expenses.list()).items.some((item) => item.id === created.id)).toBe(false);
    expect(
      (await expenses.list({ includeArchived: true })).items.some((item) => item.id === created.id),
    ).toBe(true);

    await expenses.restore(created.id);
    expect((await expenses.list()).items.some((item) => item.id === created.id)).toBe(true);
  });

  it("deletes an expense of its own workspace", async () => {
    const expenses = repository();
    const created = await createExtra(expenses, { description: "Deletable" });
    await expenses.delete(created.id);
    expect(await expenses.get(created.id)).toBeNull();
  });
});
