import { decimal, decimalEquals, decimalToString, money } from "@fairhour/money";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { forWorkspace } from "../src/repositories/base.ts";
import { BudgetsRepository } from "../src/repositories/budgets.ts";
import type { WorkspaceContext } from "../src/repositories/context.ts";
import { createTestDatabase, type TestDatabase } from "./harness.ts";
import {
  createClient,
  createMembership,
  createProject,
  createUser,
  createWorkspace,
} from "./repository-fixtures.ts";
import { describeTenantIsolation } from "./tenant-isolation.ts";

let database: TestDatabase;
let context: WorkspaceContext;
let secondContext: WorkspaceContext;
let projectId: string;
let secondProjectId: string;

beforeAll(async () => {
  database = await createTestDatabase();
  const userId = await createUser(database);
  const workspaceId = await createWorkspace(database, "budgets");
  const secondWorkspaceId = await createWorkspace(database, "budgets-other");
  context = await createMembership(database, workspaceId, userId);
  secondContext = await createMembership(database, secondWorkspaceId, userId);

  const clientId = await createClient(database, workspaceId);
  projectId = await createProject(database, workspaceId, clientId);
  const secondClientId = await createClient(database, secondWorkspaceId);
  secondProjectId = await createProject(database, secondWorkspaceId, secondClientId);
});

afterAll(async () => {
  await database.drop();
});

function repository(workspace: WorkspaceContext = context): BudgetsRepository {
  return forWorkspace(database.db, workspace).repository(BudgetsRepository);
}

describeTenantIsolation({
  name: "budgets",
  setup: async () => {
    const secondRepository = repository(secondContext);
    const foreign = await secondRepository.upsert({
      projectId: secondProjectId,
      kind: "hours",
      seconds: 3600n,
    });
    const firstRepository = repository();
    return {
      foreignId: foreign.id,
      get: (id: string) => firstRepository.get(id),
      update: (id: string) => firstRepository.archive(id),
      remove: (id: string) => firstRepository.delete(id),
      readForeign: () => secondRepository.get(foreign.id),
    };
  },
});

describe("budgets repository", () => {
  it("stores hours budgets with exact thresholds and updates them in place", async () => {
    const budgets = repository();
    const first = await budgets.upsert({
      projectId,
      kind: "hours",
      seconds: 36_000n,
      thresholds: [decimal("0.5"), decimal("1")],
    });
    expect(first.seconds).toBe(36_000n);
    expect(first.amount).toBeNull();
    expect(first.thresholds.map(decimalToString)).toEqual(["0.5000", "1.0000"]);

    const updated = await budgets.upsert({
      projectId,
      kind: "hours",
      seconds: 72_000n,
    });
    expect(updated.id).toBe(first.id);
    expect(updated.seconds).toBe(72_000n);
    expect(updated.thresholds.map(decimalToString)).toEqual(["0.5000", "1.0000"]);
    expect(await budgets.getForProject(projectId)).toMatchObject({ id: first.id });
  });

  it("stores amount budgets as bigint minor units and applies the default thresholds", async () => {
    const budgets = repository();
    const amountProjectId = await createProject(
      database,
      context.workspaceId,
      await createClient(database, context.workspaceId),
    );
    const budget = await budgets.upsert({
      projectId: amountProjectId,
      kind: "amount",
      amount: money(250_000n, "EUR"),
    });
    expect(budget.kind).toBe("amount");
    expect(budget.seconds).toBeNull();
    expect(budget.amount).toEqual({ amount: 250_000n, currency: "EUR" });
    expect(budget.thresholds.map(decimalToString)).toEqual(["0.8000", "1.0000"]);
  });

  it("lists per project and hides archived budgets from default listings", async () => {
    const budgets = repository();
    const budget = await budgets.upsert({
      projectId,
      kind: "hours",
      seconds: 1000n,
    });

    expect((await budgets.list({ projectId }))[0]?.id).toBe(budget.id);
    await budgets.archive(budget.id);

    expect(await budgets.getForProject(projectId)).toBeNull();
    expect((await budgets.list({ projectId })).some((item) => item.id === budget.id)).toBe(false);
    expect(
      (await budgets.list({ projectId, includeArchived: true })).some(
        (item) => item.id === budget.id,
      ),
    ).toBe(true);
  });

  it("round-trips exact decimal thresholds", async () => {
    const budgets = repository();
    const budget = await budgets.upsert({
      projectId,
      kind: "hours",
      seconds: 5000n,
      thresholds: [decimal("0.3333"), decimal("0.6667"), decimal("1.25")],
    });
    const stored = await budgets.get(budget.id);
    expect(stored?.thresholds.map(decimalToString)).toEqual(["0.3333", "0.6667", "1.2500"]);
    expect(decimalEquals(stored?.thresholds[0] ?? decimal("0"), decimal("0.3333"))).toBe(true);
  });

  it("deletes an unreferenced budget of its own workspace", async () => {
    const budgets = repository();
    const budget = await budgets.upsert({
      projectId,
      kind: "hours",
      seconds: 9000n,
    });
    await budgets.delete(budget.id);
    expect(await budgets.get(budget.id)).toBeNull();
  });
});
