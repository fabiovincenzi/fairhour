import type { Queryable } from "@fairhour/db";
import { describe, expect, it } from "vitest";
import type { Context, WorkspaceRole } from "../context.ts";
import { createLogger } from "../logger.ts";
import { createCaller } from "../routers/index.ts";
import type { ReportGroupBy } from "@fairhour/db";

const logger = createLogger({ level: "silent" });
const workspaceId = "00000000-0000-4000-8000-000000000001";
const membershipId = "00000000-0000-4000-8000-000000000002";
const projectId = "00000000-0000-4000-8000-000000000003";
const budgetId = "00000000-0000-4000-8000-000000000004";
const userId = "user-1";

type Result = readonly Record<string, unknown>[] | Error;

function fakeDb(selectResults: readonly Result[], executeResults: readonly Result[]): Queryable {
  const selects = [...selectResults];
  const executes = [...executeResults];
  const next = (queue: Result[]): Result => queue.shift() ?? [];
  function builder(): Record<string, unknown> {
    const chain: Record<string, unknown> = {};
    for (const method of ["from", "where", "orderBy", "limit"]) {
      chain[method] = () => chain;
    }
    chain.then = (
      onFulfilled?: ((value: unknown) => unknown) | null,
      onRejected?: ((reason: unknown) => unknown) | null,
    ) => {
      const result = next(selects);
      const promise = result instanceof Error ? Promise.reject(result) : Promise.resolve(result);
      return promise.then(onFulfilled, onRejected);
    };
    return chain;
  }
  return {
    select: () => builder(),
    execute: () => {
      const result = next(executes);
      return result instanceof Error ? Promise.reject(result) : Promise.resolve(result);
    },
  } as unknown as Queryable;
}

const userRow = {
  id: userId,
  name: "Report User",
  email: "report@example.com",
  locale: "en",
  time_zone: "Europe/Rome",
};

const hoursRow = {
  group_key: "2026-03-29",
  group_label: null,
  seconds: "10800",
  billable_seconds: "7200",
};

const amountRows = [
  { group_key: "2026-03-29", currency: "EUR", amount_minor: "12000" },
  { group_key: "2026-03-29", currency: "USD", amount_minor: "5000" },
];

function context(
  db: Queryable,
  role: WorkspaceRole = "owner",
  session: Context["session"] = {
    id: "session-1",
    userId,
    expiresAt: new Date("2027-01-01T00:00:00Z"),
  },
): Context {
  return {
    session,
    workspace: session === null ? null : { id: workspaceId, membershipId, role },
    logger,
    db,
  };
}

function callerFor(
  selectResults: readonly Result[],
  executeResults: readonly Result[],
  role: WorkspaceRole = "owner",
) {
  return createCaller(context(fakeDb(selectResults, executeResults), role));
}

const range = { from: "2026-03-01", to: "2026-03-31" } as const;

function budgetRow(
  overrides: Partial<{
    id: string;
    projectId: string;
    kind: "hours" | "amount";
    seconds: bigint | null;
    amountMinor: bigint | null;
    amountCurrency: string | null;
    thresholds: string[];
  }> = {},
) {
  return {
    id: budgetId,
    workspaceId,
    projectId,
    kind: "hours",
    seconds: 7200n,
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

describe("reports router", () => {
  it("returns grouped report rows with exact money per currency", async () => {
    const caller = callerFor(
      [[userRow]],
      [
        [
          hoursRow,
          { ...hoursRow, group_key: "2026-03-30", seconds: "3600", billable_seconds: "3600" },
        ],
        amountRows,
      ],
    );
    const rows = await caller.reports.query({ ...range, groupBy: "day", billable: true });
    expect(rows).toEqual([
      {
        key: "2026-03-29",
        label: null,
        seconds: "10800",
        billableSeconds: "7200",
        amounts: [
          { amount: "120.00", currency: "EUR" },
          { amount: "50.00", currency: "USD" },
        ],
      },
      {
        key: "2026-03-30",
        label: null,
        seconds: "3600",
        billableSeconds: "3600",
        amounts: [],
      },
    ]);
  });

  it("exposes every fixed grouping procedure", async () => {
    const groups: readonly ReportGroupBy[] = [
      "day",
      "week",
      "month",
      "client",
      "project",
      "task",
      "tag",
      "member",
    ];
    for (const groupBy of groups) {
      const caller = callerFor([[userRow]], [[], []]);
      const procedure =
        groupBy === "day"
          ? caller.reports.byDay
          : groupBy === "week"
            ? caller.reports.byWeek
            : groupBy === "month"
              ? caller.reports.byMonth
              : groupBy === "client"
                ? caller.reports.byClient
                : groupBy === "project"
                  ? caller.reports.byProject
                  : groupBy === "task"
                    ? caller.reports.byTask
                    : groupBy === "tag"
                      ? caller.reports.byTag
                      : caller.reports.byMember;
      await expect(procedure(range)).resolves.toEqual([]);
    }
  });

  it("maps effective rates including the null case", async () => {
    const caller = callerFor(
      [[userRow]],
      [
        [
          { currency: "EUR", seconds: "7200", amount_minor: "12000" },
          { currency: "USD", seconds: "0", amount_minor: "0" },
        ],
      ],
    );
    await expect(caller.reports.effectiveRate(range)).resolves.toEqual([
      {
        currency: "EUR",
        seconds: "7200",
        amount: { amount: "120.00", currency: "EUR" },
        rate: { amount: "60.00", currency: "EUR" },
      },
      {
        currency: "USD",
        seconds: "0",
        amount: { amount: "0.00", currency: "USD" },
        rate: null,
      },
    ]);
  });

  it("maps hours and amount budget burn with other currencies", async () => {
    const hours = await callerFor(
      [[userRow], [budgetRow({ thresholds: ["0.5000", "1.5000"] })]],
      [
        [{ ...hoursRow, group_key: projectId }],
        [{ group_key: projectId, currency: "EUR", amount_minor: "12000" }],
      ],
    ).reports.budgetBurn(range);
    expect(hours).toEqual([
      {
        budgetId,
        projectId,
        kind: "hours",
        thresholds: ["0.5000", "1.5000"],
        budgetSeconds: "7200",
        budgetAmount: null,
        consumedSeconds: "10800",
        consumedAmount: null,
        otherAmounts: [],
        remainingSeconds: "-3600",
        remainingAmount: null,
        ratio: "1.5000",
        crossed: ["0.5000", "1.5000"],
        status: {
          kind: "hours",
          budget: "7200",
          consumed: "10800",
          remaining: "-3600",
          ratio: "1.5000",
          crossed: ["0.5000", "1.5000"],
        },
      },
    ]);

    const amount = await callerFor(
      [
        [userRow],
        [
          budgetRow({
            kind: "amount",
            seconds: null,
            amountMinor: 4000n,
            amountCurrency: "EUR",
            thresholds: ["0.5000", "1.0000"],
          }),
        ],
      ],
      [
        [{ ...hoursRow, group_key: projectId }],
        [
          { group_key: projectId, currency: "EUR", amount_minor: "2500" },
          { group_key: projectId, currency: "USD", amount_minor: "9000" },
        ],
      ],
    ).reports.budgetBurn({ ...range, projectId });
    expect(amount).toHaveLength(1);
    expect(amount[0]).toMatchObject({
      kind: "amount",
      budgetSeconds: null,
      budgetAmount: { amount: "40.00", currency: "EUR" },
      consumedSeconds: "10800",
      consumedAmount: { amount: "25.00", currency: "EUR" },
      otherAmounts: [{ amount: "90.00", currency: "USD" }],
      remainingSeconds: null,
      remainingAmount: { amount: "15.00", currency: "EUR" },
      ratio: "0.6250",
      crossed: ["0.5000"],
      status: {
        kind: "amount",
        budget: { amount: "40.00", currency: "EUR" },
        consumed: { amount: "25.00", currency: "EUR" },
        remaining: { amount: "15.00", currency: "EUR" },
        ratio: "0.6250",
        crossed: ["0.5000"],
      },
    });
  });

  it("allows viewers and rejects anonymous or invalid requests", async () => {
    await expect(callerFor([[userRow]], [[], []], "viewer").reports.byDay(range)).resolves.toEqual(
      [],
    );

    const anonymous = createCaller(context(fakeDb([], []), "owner", null));
    await expect(anonymous.reports.byDay(range)).rejects.toMatchObject({
      code: "UNAUTHORIZED",
    });

    await expect(
      callerFor([], []).reports.query({
        from: "2026-04-01",
        to: "2026-03-01",
        groupBy: "day",
      }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });

    await expect(
      callerFor([], []).reports.budgetBurn({ from: "2026-04-01", to: "2026-03-01" }),
    ).rejects.toMatchObject({ code: "BAD_REQUEST" });
  });
});
