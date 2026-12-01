import { MissingRateError } from "@fairhour/core";
import { decimal, decimalEquals, decimalToString } from "@fairhour/money";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { forWorkspace } from "../src/repositories/base.ts";
import type { WorkspaceContext } from "../src/repositories/context.ts";
import { RatesRepository } from "../src/repositories/rates.ts";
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
  const workspaceId = await createWorkspace(database, "rates");
  const secondWorkspaceId = await createWorkspace(database, "rates-other");
  context = await createMembership(database, workspaceId, userId);
  secondContext = await createMembership(database, secondWorkspaceId, userId);
  clientId = await createClient(database, workspaceId);
  projectId = await createProject(database, workspaceId, clientId);
  taskId = await createTask(database, workspaceId, projectId);
});

afterAll(async () => {
  await database.drop();
});

function repository(workspace: WorkspaceContext = context): RatesRepository {
  return forWorkspace(database.db, workspace).repository(RatesRepository);
}

describeTenantIsolation({
  name: "rates",
  setup: async () => {
    const secondRepository = repository(secondContext);
    const foreign = await secondRepository.set({
      scope: "workspace",
      unit: "hour",
      amount: decimal("150"),
      currency: "EUR",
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

describe("rates repository", () => {
  it("round-trips exact decimals and upserts the active rate for a target", async () => {
    const rates = repository();
    const first = await rates.set({
      scope: "workspace",
      unit: "hour",
      amount: decimal("95.12345678"),
      currency: "EUR",
    });
    expect(decimalToString(first.amount)).toBe("95.12345678");
    expect(first.currency).toBe("EUR");

    const updated = await rates.set({
      scope: "workspace",
      unit: "hour",
      amount: decimal("100.5"),
      currency: "EUR",
    });
    expect(updated.id).toBe(first.id);
    expect(decimalToString(updated.amount)).toBe("100.50000000");

    const fetched = await rates.get(first.id);
    expect(fetched).not.toBeNull();
    expect(decimalEquals(fetched?.amount ?? decimal("0"), decimal("100.5"))).toBe(true);
    expect((await rates.list()).filter((rate) => rate.scope === "workspace")).toHaveLength(1);
  });

  it("resolves from task to project to client to workspace and skips archived rates", async () => {
    const rates = repository();
    await rates.set({
      scope: "workspace",
      unit: "hour",
      amount: decimal("50"),
      currency: "EUR",
    });
    await rates.set({
      scope: "client",
      clientId,
      unit: "hour",
      amount: decimal("60"),
      currency: "EUR",
    });
    const projectRate = await rates.set({
      scope: "project",
      projectId,
      unit: "hour",
      amount: decimal("70"),
      currency: "EUR",
    });
    const taskRate = await rates.set({
      scope: "task",
      taskId,
      unit: "hour",
      amount: decimal("80"),
      currency: "EUR",
    });

    const fromTask = await rates.resolve({ clientId, projectId, taskId, unit: "hour" });
    expect(fromTask.source).toBe("task");
    expect(decimalToString(fromTask.rate.amount)).toBe("80.00000000");

    await rates.archive(taskRate.id);
    const fromProject = await rates.resolve({ clientId, projectId, taskId, unit: "hour" });
    expect(fromProject.source).toBe("project");
    expect(decimalToString(fromProject.rate.amount)).toBe("70.00000000");

    await rates.archive(projectRate.id);
    const fromClient = await rates.resolve({ clientId, projectId, unit: "hour" });
    expect(fromClient.source).toBe("client");
  });

  it("converts a resolved rate with an explicit exchange rate", async () => {
    const rates = repository();
    await rates.set({
      scope: "workspace",
      unit: "day",
      amount: decimal("420"),
      currency: "EUR",
    });

    const resolved = await rates.resolve({
      clientId,
      unit: "day",
      currency: "USD",
      exchangeRates: [{ from: "EUR", rate: decimal("1.1") }],
    });
    expect(resolved.source).toBe("workspace");
    expect(resolved.rate.currency).toBe("USD");
    expect(decimalEquals(resolved.rate.amount, decimal("462"))).toBe(true);
    expect(resolved.converted?.exchangeRate).toEqual(decimal("1.1"));
  });

  it("throws when the requested unit has no rate at any level", async () => {
    const rates = repository();
    for (const rate of await rates.list()) {
      if (rate.unit === "day") await rates.archive(rate.id);
    }
    await expect(rates.resolve({ clientId, unit: "day", currency: "CHF" })).rejects.toBeInstanceOf(
      MissingRateError,
    );
  });

  it("hides archived rates from listings and shows them on request", async () => {
    const rates = repository();
    const rate = await rates.set({
      scope: "client",
      clientId,
      unit: "day",
      amount: decimal("500"),
      currency: "EUR",
    });
    await rates.archive(rate.id);

    expect(
      (await rates.list({ scope: "client" })).some((candidate) => candidate.id === rate.id),
    ).toBe(false);
    expect(
      (await rates.list({ scope: "client", includeArchived: true })).some(
        (candidate) => candidate.id === rate.id,
      ),
    ).toBe(true);
  });

  it("deletes a rate of its own workspace", async () => {
    const rates = repository();
    const rate = await rates.set({
      scope: "client",
      clientId,
      unit: "day",
      amount: decimal("600"),
      currency: "EUR",
    });
    await rates.delete(rate.id);
    expect(await rates.get(rate.id)).toBeNull();
  });
});
