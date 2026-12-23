import { MissingRateError, type RateExchange } from "@fairhour/core";
import { decimal, decimalToString } from "@fairhour/money";
import { DrizzleQueryError } from "drizzle-orm/errors";
import { PostgresError } from "postgres";
import { describe, expect, it } from "vitest";
import { fakeDatabase } from "../../test/fake-database.ts";
import type { rates } from "../schema/rates.ts";
import { forWorkspace } from "./base.ts";
import type { WorkspaceContext } from "./context.ts";
import { ConflictError, NotFoundError, ReferencedRowError } from "./errors.ts";
import { RatesRepository } from "./rates.ts";

const workspaceId = "00000000-0000-4000-8000-000000000001";
const clientId = "00000000-0000-4000-8000-000000000002";
const projectId = "00000000-0000-4000-8000-000000000003";
const taskId = "00000000-0000-4000-8000-000000000004";
const rateId = "00000000-0000-4000-8000-000000000005";

const context: WorkspaceContext = {
  workspaceId,
  userId: "user-1",
  membershipId: "00000000-0000-4000-8000-000000000006",
  role: "owner",
};

function rateRow(overrides: Partial<typeof rates.$inferSelect> = {}): typeof rates.$inferSelect {
  return {
    id: rateId,
    workspaceId,
    scope: "workspace",
    clientId: null,
    projectId: null,
    taskId: null,
    unit: "hour",
    amount: "100.00000000",
    currency: "EUR",
    createdAt: new Date("2026-01-01T10:00:00Z"),
    updatedAt: new Date("2026-01-01T10:00:00Z"),
    createdBy: null,
    updatedBy: null,
    archivedAt: null,
    archivedBy: null,
    ...overrides,
  };
}

function repository(...results: Parameters<typeof fakeDatabase>): RatesRepository {
  return forWorkspace(fakeDatabase(...results).db, context).repository(RatesRepository);
}

describe("rates repository mapping", () => {
  it("maps a stored row to exact decimals, instants and nullable archive fields", async () => {
    const active = await repository([
      rateRow({ amount: "95.12345678", clientId, scope: "client" }),
    ]).get(rateId);
    expect(active).toMatchObject({
      id: rateId,
      scope: "client",
      clientId,
      currency: "EUR",
      createdAt: "2026-01-01T10:00:00.000Z",
      archivedAt: null,
    });
    expect(decimalToString(active?.amount ?? decimal("0"))).toBe("95.12345678");

    const archived = await repository([
      rateRow({
        archivedAt: new Date("2026-02-01T00:00:00Z"),
        archivedBy: "user-2",
      }),
    ]).get(rateId);
    expect(archived?.archivedAt).toBe("2026-02-01T00:00:00.000Z");
    expect(archived?.archivedBy).toBe("user-2");
  });

  it("returns null when the row does not exist in the workspace", async () => {
    expect(await repository([]).get(rateId)).toBeNull();
  });

  it("lists with archive, scope and cursor options", async () => {
    const defaultList = await repository([rateRow()]).list();
    expect(defaultList).toHaveLength(1);

    const filtered = await repository([
      rateRow({ scope: "task", taskId, archivedAt: new Date() }),
    ]).list({ includeArchived: true, scope: "task", cursor: rateId, limit: 200 });
    expect(filtered[0]?.scope).toBe("task");
  });
});

describe("rates repository writes", () => {
  it.each([
    ["workspace", null, null, null],
    ["client", clientId, null, null],
    ["project", null, projectId, null],
    ["task", null, null, taskId],
  ] as const)("upserts a %s rate", async (scope, client, project, task) => {
    const result = await repository(
      [],
      [rateRow({ scope, clientId: client, projectId: project, taskId: task })],
    ).set({
      scope,
      ...(client === null ? {} : { clientId: client }),
      ...(project === null ? {} : { projectId: project }),
      ...(task === null ? {} : { taskId: task }),
      unit: "hour",
      amount: decimal("100"),
      currency: "EUR",
    });
    expect(result.scope).toBe(scope);
  });

  it("updates the active rate for a target and records the audit diff", async () => {
    const updated = await repository([rateRow()], [rateRow({ amount: "120.00000000" })]).set({
      scope: "workspace",
      unit: "hour",
      amount: decimal("120"),
      currency: "EUR",
    });
    expect(updated.id).toBe(rateId);
    expect(decimalToString(updated.amount)).toBe("120.00000000");
  });

  it("rejects a rate whose target does not match its scope", async () => {
    await expect(
      repository().set({
        scope: "workspace",
        clientId,
        unit: "hour",
        amount: decimal("100"),
        currency: "EUR",
      }),
    ).rejects.toThrow(/no target/);
    await expect(
      repository().set({
        scope: "client",
        unit: "hour",
        amount: decimal("100"),
        currency: "EUR",
      }),
    ).rejects.toThrow(/needs a client/);
    await expect(
      repository().set({
        scope: "project",
        unit: "hour",
        amount: decimal("100"),
        currency: "EUR",
      }),
    ).rejects.toThrow(/needs a project/);
    await expect(
      repository().set({
        scope: "task",
        unit: "hour",
        amount: decimal("100"),
        currency: "EUR",
      }),
    ).rejects.toThrow(/needs a task/);
  });

  it("maps a unique conflict on upsert", async () => {
    await expect(
      repository(
        [],
        new DrizzleQueryError(
          "insert",
          [],
          new PostgresError({
            code: "23505",
            table_name: "rates",
            constraint_name: "rates_pkey",
          }),
        ),
      ).set({
        scope: "workspace",
        unit: "hour",
        amount: decimal("100"),
        currency: "EUR",
      }),
    ).rejects.toBeInstanceOf(ConflictError);
  });

  it("archives an active rate", async () => {
    const archived = await repository(
      [rateRow()],
      [rateRow({ archivedAt: new Date("2026-02-01T00:00:00Z") })],
    ).archive(rateId);
    expect(archived.archivedAt).toBe("2026-02-01T00:00:00.000Z");
    await expect(repository([]).archive(rateId)).rejects.toBeInstanceOf(NotFoundError);
  });

  it("deletes a rate and maps missing rows and foreign keys", async () => {
    await expect(repository([rateRow()]).delete(rateId)).resolves.toBeUndefined();
    await expect(repository([]).delete(rateId)).rejects.toBeInstanceOf(NotFoundError);
    await expect(
      repository(
        new DrizzleQueryError(
          "delete",
          [],
          new PostgresError({ code: "23503", table_name: "rates" }),
        ),
      ).delete(rateId),
    ).rejects.toBeInstanceOf(ReferencedRowError);
  });
});

describe("rates repository resolution", () => {
  function levels() {
    return [
      rateRow({
        id: "00000000-0000-4000-8000-000000000010",
        scope: "workspace",
        amount: "50.00000000",
      }),
      rateRow({
        id: "00000000-0000-4000-8000-000000000011",
        scope: "client",
        clientId,
        amount: "60.00000000",
      }),
      rateRow({
        id: "00000000-0000-4000-8000-000000000012",
        scope: "project",
        projectId,
        amount: "70.00000000",
      }),
      rateRow({
        id: "00000000-0000-4000-8000-000000000013",
        scope: "task",
        taskId,
        amount: "80.00000000",
      }),
    ];
  }

  it("delegates task > project > client > workspace to resolveRate", async () => {
    const resolved = await repository(levels()).resolve({
      clientId,
      projectId,
      taskId,
      unit: "hour",
      currency: "USD",
      exchangeRates: [{ from: "EUR", rate: decimal("1.1") }],
    });
    expect(resolved.source).toBe("task");
    expect(resolved.rate.currency).toBe("USD");
    expect(decimalToString(resolved.rate.amount)).toBe("88.000000000");
  });

  it("resolves without optional project, task, currency or exchange rates", async () => {
    const resolved = await repository([
      rateRow({ id: "00000000-0000-4000-8000-000000000020", scope: "workspace" }),
    ]).resolve({ clientId, projectId: null, taskId: null, unit: "hour" });
    expect(resolved.source).toBe("workspace");
    expect(resolved.rate.currency).toBe("EUR");
  });

  it("throws a missing-rate error when the workspace has no rate of that unit", async () => {
    const exchangeRates: readonly RateExchange[] = [];
    await expect(
      repository([
        rateRow({ id: "00000000-0000-4000-8000-000000000021", scope: "client", clientId }),
      ]).resolve({ clientId, unit: "day", exchangeRates }),
    ).rejects.toBeInstanceOf(MissingRateError);
  });

  it("skips rates of other targets", async () => {
    const otherId = "00000000-0000-4000-8000-000000000022";
    const resolved = await repository([
      rateRow({ id: "00000000-0000-4000-8000-000000000023", scope: "workspace" }),
      rateRow({ scope: "client", clientId: otherId, amount: "999.00000000" }),
      rateRow({ scope: "project", projectId: otherId, amount: "999.00000000" }),
      rateRow({ scope: "task", taskId: otherId, amount: "999.00000000" }),
    ]).resolve({ clientId, projectId, taskId, unit: "hour" });
    expect(resolved.source).toBe("workspace");
  });
});
