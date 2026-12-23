import { decimal } from "@fairhour/money";
import { describe, expect, it } from "vitest";
import type { Queryable } from "./base.ts";
import { forWorkspace } from "./base.ts";
import type { WorkspaceContext } from "./context.ts";
import type { BudgetKind } from "./budgets.ts";
import { ReportsRepository } from "./reports.ts";

const workspaceId = "00000000-0000-4000-8000-000000000001";
const projectId = "00000000-0000-4000-8000-000000000002";

const context: WorkspaceContext = {
  workspaceId,
  userId: "user-1",
  membershipId: "00000000-0000-4000-8000-000000000003",
  role: "owner",
};

type Result = readonly Record<string, unknown>[] | Error;

function fakeDb(options: { readonly select?: Result; readonly execute?: readonly Result[] }) {
  const selectQueue = options.select === undefined ? [] : [options.select];
  const executeQueue = [...(options.execute ?? [])];
  function next(queue: Result[]): Result {
    const item = queue.shift();
    return item ?? [];
  }
  function builder(getResult: () => Result): Record<string, unknown> {
    const chain: Record<string, unknown> = {};
    for (const method of ["from", "where", "orderBy", "limit"]) {
      chain[method] = () => chain;
    }
    chain.then = (
      onFulfilled?: ((value: unknown) => unknown) | null,
      onRejected?: ((reason: unknown) => unknown) | null,
    ) => {
      const result = getResult();
      const promise = result instanceof Error ? Promise.reject(result) : Promise.resolve(result);
      return promise.then(onFulfilled, onRejected);
    };
    return chain;
  }
  const db = {
    select: () => builder(() => next(selectQueue)),
    execute: () => {
      const result = next(executeQueue);
      return result instanceof Error ? Promise.reject(result) : Promise.resolve(result);
    },
  } as unknown as Queryable;
  return db;
}

function repository(execute: readonly Result[] = [[], []], select: Result = []): ReportsRepository {
  return forWorkspace(fakeDb({ execute, select }), context).repository(ReportsRepository);
}

const range = {
  from: "2026-03-01",
  to: "2026-03-31",
  timeZone: "Europe/Rome",
} as const;

const hoursRow = {
  group_key: "2026-03-29",
  group_label: null,
  seconds: "10800",
  billable_seconds: "7200",
};

const amountRow = {
  group_key: "2026-03-29",
  currency: "EUR",
  amount_minor: "12000",
};

function budgetRow(
  overrides: Partial<{
    id: string;
    projectId: string;
    kind: BudgetKind;
    seconds: bigint | null;
    amountMinor: bigint | null;
    amountCurrency: string | null;
    thresholds: string[];
  }> = {},
) {
  return {
    id: "00000000-0000-4000-8000-000000000010",
    workspaceId,
    projectId,
    kind: "hours",
    seconds: 36_000n,
    amountMinor: null,
    amountCurrency: null,
    thresholds: ["0.8000", "1.0000"],
    createdAt: new Date("2026-03-01T00:00:00Z"),
    updatedAt: new Date("2026-03-01T00:00:00Z"),
    createdBy: null,
    updatedBy: null,
    archivedAt: null,
    archivedBy: null,
    ...overrides,
  };
}

describe("reports repository mapping", () => {
  it("merges hour rows with exact amounts per currency and label", async () => {
    const rows = await repository([
      [hoursRow],
      [amountRow, { group_key: "2026-03-29", currency: "USD", amount_minor: "5000" }],
    ]).aggregate({ ...range, groupBy: "day" });
    expect(rows).toEqual([
      {
        key: "2026-03-29",
        label: null,
        seconds: 10_800n,
        billableSeconds: 7200n,
        amounts: [
          { amount: 12_000n, currency: "EUR" },
          { amount: 5000n, currency: "USD" },
        ],
      },
    ]);
  });

  it("leaves amounts empty for groups without priced rows", async () => {
    const rows = await repository([[hoursRow], []]).aggregate({ ...range, groupBy: "day" });
    expect(rows[0]?.amounts).toEqual([]);
  });

  it("covers every grouping and the filter fragments", async () => {
    const filters = {
      ...range,
      clientId: "00000000-0000-4000-8000-000000000020",
      projectId,
      taskId: "00000000-0000-4000-8000-000000000021",
      tagIds: ["00000000-0000-4000-8000-000000000022", "00000000-0000-4000-8000-000000000022"],
      userId: "user-1",
      billable: true,
    };
    const calls: (keyof ReturnType<typeof repository>)[] = [];
    const repo = repository([[], [], [], [], [], [], [], [], [], [], [], [], [], [], [], []]);
    for (const groupBy of [
      "day",
      "week",
      "month",
      "client",
      "project",
      "task",
      "tag",
      "member",
    ] as const) {
      await expect(repo.aggregate({ ...filters, groupBy })).resolves.toEqual([]);
      calls.push("aggregate");
    }
    await expect(repo.report({ ...range, groupBy: "day" })).resolves.toEqual([]);
    await expect(repo.byDay({ ...range })).resolves.toEqual([]);
    await expect(repo.byWeek({ ...range })).resolves.toEqual([]);
    await expect(repo.byMonth({ ...range })).resolves.toEqual([]);
    await expect(repo.byClient({ ...range })).resolves.toEqual([]);
    await expect(repo.byProject({ ...range })).resolves.toEqual([]);
    await expect(repo.byTask({ ...range })).resolves.toEqual([]);
    await expect(repo.byTag({ ...range })).resolves.toEqual([]);
    await expect(repo.byMember({ ...range })).resolves.toEqual([]);
    expect(calls).toHaveLength(8);
  });

  it("validates report filters", async () => {
    await expect(
      repository().aggregate({ ...range, from: "2026-04-01", groupBy: "day" }),
    ).rejects.toThrow(/from must not be after to/);
    await expect(
      repository().aggregate({ ...range, timeZone: "Bad/Zone", groupBy: "day" }),
    ).rejects.toThrow();
    await expect(
      repository().aggregate({ ...range, projectId: "bad", groupBy: "day" }),
    ).rejects.toThrow();
  });

  it("maps effective rates per currency and handles zero seconds", async () => {
    const rows = await repository([
      [
        { currency: "EUR", seconds: "7200", amount_minor: "10000" },
        { currency: "USD", seconds: "0", amount_minor: "0" },
      ],
    ]).effectiveRate({ ...range, userId: "user-1" });
    expect(rows).toEqual([
      {
        currency: "EUR",
        seconds: 7200n,
        amount: { amount: 10_000n, currency: "EUR" },
        rate: { amount: 5000n, currency: "EUR" },
      },
      { currency: "USD", seconds: 0n, amount: { amount: 0n, currency: "USD" }, rate: null },
    ]);
  });
});

describe("reports repository budget burn mapping", () => {
  it("maps hours budgets with consumption and thresholds", async () => {
    const repo = repository(
      [[{ ...hoursRow, group_key: projectId }], []],
      [budgetRow({ thresholds: ["0.5000", "1.0000"] })],
    );
    const burns = await repo.budgetBurn({ ...range });
    expect(burns).toHaveLength(1);
    expect(burns[0]).toMatchObject({
      budgetId: "00000000-0000-4000-8000-000000000010",
      projectId,
      kind: "hours",
      budgetSeconds: 36_000n,
      consumedSeconds: 10_800n,
      consumedAmount: null,
      remainingSeconds: 25_200n,
      remainingAmount: null,
    });
    expect(burns[0]?.thresholds.map((value) => value.coefficient)).toEqual([5000n, 10_000n]);
    expect(burns[0]?.status.kind).toBe("hours");
    expect(burns[0]?.crossed).toEqual([]);
  });

  it("maps amount budgets, keeping other currencies separate", async () => {
    const repo = repository(
      [
        [{ ...hoursRow, group_key: projectId }],
        [
          { group_key: projectId, currency: "EUR", amount_minor: "2500" },
          { group_key: projectId, currency: "USD", amount_minor: "9000" },
        ],
      ],
      [
        budgetRow({
          id: "00000000-0000-4000-8000-000000000011",
          kind: "amount",
          seconds: null,
          amountMinor: 4000n,
          amountCurrency: "EUR",
          thresholds: ["0.8000", "1.0000"],
        }),
      ],
    );
    const [burn] = await repo.budgetBurn({ ...range, projectId });
    expect(burn).toMatchObject({
      kind: "amount",
      budgetSeconds: null,
      consumedAmount: { amount: 2500n, currency: "EUR" },
      remainingAmount: { amount: 1500n, currency: "EUR" },
      consumedSeconds: 10_800n,
      remainingSeconds: null,
    });
    expect(burn?.otherAmounts).toEqual([{ amount: 9000n, currency: "USD" }]);
    expect(burn?.status.kind).toBe("amount");
    expect(burn?.ratio).toEqual(decimal("0.6250"));
  });

  it("treats a project with no report group as zero consumption and handles empty budgets", async () => {
    const repo = repository([[], []], [budgetRow({ id: "00000000-0000-4000-8000-000000000012" })]);
    const [burn] = await repo.budgetBurn({ ...range });
    expect(burn?.consumedSeconds).toBe(0n);
    expect(burn?.otherAmounts).toEqual([]);
    expect(burn?.budgetSeconds).toBe(36_000n);

    expect(await repository([], []).budgetBurn({ ...range })).toEqual([]);
  });

  it("rejects invalid budget burn input", async () => {
    await expect(
      repository().budgetBurn({ ...range, from: "2026-05-01", to: "2026-04-01" }),
    ).rejects.toThrow(/from must not be after to/);
    await expect(repository().budgetBurn({ ...range, timeZone: "Bad/Zone" })).rejects.toThrow();
  });
});
