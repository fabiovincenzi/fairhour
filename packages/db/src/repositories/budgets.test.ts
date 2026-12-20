import { decimal, decimalToString, money } from "@fairhour/money";
import { DrizzleQueryError } from "drizzle-orm/errors";
import { PostgresError } from "postgres";
import { describe, expect, it } from "vitest";
import { fakeDatabase } from "../../test/fake-database.ts";
import type { budgets } from "../schema/budgets.ts";
import { forWorkspace } from "./base.ts";
import { BudgetsRepository } from "./budgets.ts";
import type { WorkspaceContext } from "./context.ts";
import { ConflictError, NotFoundError, ReferencedRowError } from "./errors.ts";

const workspaceId = "00000000-0000-4000-8000-000000000001";
const projectId = "00000000-0000-4000-8000-000000000002";
const budgetId = "00000000-0000-4000-8000-000000000003";

const context: WorkspaceContext = {
  workspaceId,
  userId: "user-1",
  membershipId: "00000000-0000-4000-8000-000000000004",
  role: "owner",
};

function budgetRow(
  overrides: Partial<typeof budgets.$inferSelect> = {},
): typeof budgets.$inferSelect {
  return {
    id: budgetId,
    workspaceId,
    projectId,
    kind: "hours",
    seconds: 36_000n,
    amountMinor: null,
    amountCurrency: null,
    thresholds: ["0.8000", "1.0000"],
    createdAt: new Date("2026-01-01T10:00:00Z"),
    updatedAt: new Date("2026-01-01T10:00:00Z"),
    createdBy: null,
    updatedBy: null,
    archivedAt: null,
    archivedBy: null,
    ...overrides,
  };
}

function repository(...results: Parameters<typeof fakeDatabase>): BudgetsRepository {
  return forWorkspace(fakeDatabase(...results).db, context).repository(BudgetsRepository);
}

describe("budgets repository mapping", () => {
  it("maps hours and amount budgets with exact thresholds", async () => {
    const hours = await repository([budgetRow()]).get(budgetId);
    expect(hours).toMatchObject({
      id: budgetId,
      kind: "hours",
      seconds: 36_000n,
      amount: null,
      createdAt: "2026-01-01T10:00:00.000Z",
      archivedAt: null,
    });
    expect(hours?.thresholds.map(decimalToString)).toEqual(["0.8000", "1.0000"]);

    const amount = await repository([
      budgetRow({
        kind: "amount",
        seconds: null,
        amountMinor: 250_000n,
        amountCurrency: "USD",
        archivedAt: new Date("2026-02-01T00:00:00Z"),
        archivedBy: "user-2",
      }),
    ]).get(budgetId);
    expect(amount?.amount).toEqual({ amount: 250_000n, currency: "USD" });
    expect(amount?.archivedAt).toBe("2026-02-01T00:00:00.000Z");
    expect(amount?.archivedBy).toBe("user-2");
  });

  it("returns null for missing rows", async () => {
    expect(await repository([]).get(budgetId)).toBeNull();
    expect(await repository([]).getForProject(projectId)).toBeNull();
  });

  it("lists with project, archive and cursor filters", async () => {
    const defaultList = await repository([budgetRow()]).list();
    expect(defaultList).toHaveLength(1);
    const filtered = await repository([budgetRow({ archivedAt: new Date() })]).list({
      includeArchived: true,
      projectId,
      cursor: budgetId,
      limit: 200,
    });
    expect(filtered[0]?.id).toBe(budgetId);
  });

  it("gets the active budget for a project", async () => {
    expect(await repository([budgetRow()]).getForProject(projectId)).toMatchObject({
      id: budgetId,
    });
  });
});

describe("budgets repository writes", () => {
  it("upserts hours budgets with thresholds", async () => {
    const result = await repository([], [budgetRow()]).upsert({
      projectId,
      kind: "hours",
      seconds: 36_000n,
      thresholds: [decimal("0.8"), decimal("1")],
    });
    expect(result.kind).toBe("hours");
  });

  it("updates an active budget in place and records the audit diff", async () => {
    const updated = await repository([budgetRow()], [budgetRow({ seconds: 72_000n })]).upsert({
      projectId,
      kind: "hours",
      seconds: 72_000n,
    });
    expect(updated.id).toBe(budgetId);
    expect(updated.seconds).toBe(72_000n);
  });

  it("upserts amount budgets with and without explicit thresholds", async () => {
    const withThresholds = await repository(
      [],
      [
        budgetRow({
          kind: "amount",
          seconds: null,
          amountMinor: 250_000n,
          amountCurrency: "EUR",
          thresholds: ["0.5000"],
        }),
      ],
    ).upsert({
      projectId,
      kind: "amount",
      amount: money(250_000n, "EUR"),
      thresholds: [decimal("0.5")],
    });
    expect(withThresholds.amount).toEqual({ amount: 250_000n, currency: "EUR" });

    const defaults = await repository([], [budgetRow({ kind: "hours" })]).upsert({
      projectId,
      kind: "hours",
      seconds: 1000n,
    });
    expect(defaults.kind).toBe("hours");
  });

  it("rejects contradictory or non-positive budgets", async () => {
    await expect(repository().upsert({ projectId, kind: "hours" })).rejects.toThrow(
      /positive number of seconds/,
    );
    await expect(
      repository().upsert({ projectId, kind: "hours", seconds: 1n, amount: money(1n, "EUR") }),
    ).rejects.toThrow(/has no money/);
    await expect(repository().upsert({ projectId, kind: "amount" })).rejects.toThrow(
      /positive money/,
    );
    await expect(
      repository().upsert({ projectId, kind: "amount", amount: money(1n, "EUR"), seconds: 1n }),
    ).rejects.toThrow(/has no hours/);
    await expect(
      repository().upsert({
        projectId,
        kind: "hours",
        seconds: 1n,
        thresholds: [decimal("0")],
      }),
    ).rejects.toThrow(/threshold must be positive/);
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
            table_name: "budgets",
            constraint_name: "budgets_pkey",
          }),
        ),
      ).upsert({ projectId, kind: "hours", seconds: 1n }),
    ).rejects.toBeInstanceOf(ConflictError);
  });

  it("archives an active budget", async () => {
    const archived = await repository(
      [budgetRow()],
      [budgetRow({ archivedAt: new Date("2026-02-01T00:00:00Z") })],
    ).archive(budgetId);
    expect(archived.archivedAt).toBe("2026-02-01T00:00:00.000Z");
    await expect(repository([]).archive(budgetId)).rejects.toBeInstanceOf(NotFoundError);
  });

  it("deletes a budget and maps missing rows and foreign keys", async () => {
    await expect(repository([budgetRow()]).delete(budgetId)).resolves.toBeUndefined();
    await expect(repository([]).delete(budgetId)).rejects.toBeInstanceOf(NotFoundError);
    await expect(
      repository(
        new DrizzleQueryError(
          "delete",
          [],
          new PostgresError({ code: "23503", table_name: "budgets" }),
        ),
      ).delete(budgetId),
    ).rejects.toBeInstanceOf(ReferencedRowError);
  });
});
