import { describe, expect, it } from "vitest";

import type { BudgetDto, ProjectDto, ResolvedRateDto, TimeEntryDto } from "./types";
import { billableSeconds, computeConsumedAmount } from "./usage";

function project(overrides: Partial<ProjectDto> = {}): ProjectDto {
  return {
    id: "project-1",
    workspaceId: "workspace-1",
    clientId: "client-1",
    name: "Alpha",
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
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    createdBy: null,
    updatedBy: null,
    archivedAt: null,
    archivedBy: null,
    ...overrides,
  };
}

function budget(overrides: Partial<BudgetDto> = {}): BudgetDto {
  return {
    id: "budget-1",
    workspaceId: "workspace-1",
    projectId: "project-1",
    kind: "amount",
    seconds: null,
    amount: { amount: "1000.00", currency: "EUR" },
    thresholds: ["0.8000", "1.0000"],
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    createdBy: null,
    updatedBy: null,
    archivedAt: null,
    archivedBy: null,
    ...overrides,
  };
}

function entry(overrides: Partial<TimeEntryDto> = {}): TimeEntryDto {
  return {
    id: "entry-1",
    workspaceId: "workspace-1",
    userId: "user-1",
    projectId: "project-1",
    taskId: null,
    description: "Work",
    startedAt: "2026-03-02T09:00:00.000Z",
    endedAt: "2026-03-02T10:00:00.000Z",
    durationSeconds: "3600",
    billable: true,
    source: "web",
    tagIds: [],
    createdAt: "2026-03-02T10:00:00.000Z",
    updatedAt: "2026-03-02T10:00:00.000Z",
    createdBy: null,
    updatedBy: null,
    deletedAt: null,
    deletedBy: null,
    ...overrides,
  };
}

function rate(amount: string, unit: ResolvedRateDto["unit"] = "hour"): ResolvedRateDto {
  return { rate: { amount, currency: "EUR" }, unit, source: "project" };
}

describe("billableSeconds", () => {
  it("sums stopped billable entries only", () => {
    const entries = [
      entry({ id: "entry-1", durationSeconds: "3600" }),
      entry({ id: "entry-2", durationSeconds: "1800", billable: false }),
      entry({ id: "entry-3", durationSeconds: "600", endedAt: null }),
    ];
    expect(billableSeconds(entries)).toBe(3600n);
  });
});

describe("computeConsumedAmount", () => {
  it("bills an hourly project with its resolved rate", () => {
    const result = computeConsumedAmount({
      budget: budget(),
      project: project(),
      entries: [
        entry({ id: "entry-1" }),
        entry({
          id: "entry-2",
          startedAt: "2026-03-03T09:00:00.000Z",
          endedAt: "2026-03-03T11:00:00.000Z",
          durationSeconds: "7200",
        }),
      ],
      rate: rate("60.00"),
      timeZone: "UTC",
    });
    expect(result).toEqual({ amount: "180.00", currency: "EUR" });
  });

  it("bills a day-rate project per local day", () => {
    const result = computeConsumedAmount({
      budget: budget({ amount: { amount: "2000.00", currency: "EUR" } }),
      project: project({
        billingMode: "day-rate",
        hoursPerDay: "8",
        halfDayMaxHours: "4",
      }),
      entries: [
        entry({
          id: "entry-1",
          startedAt: "2026-03-02T09:00:00.000Z",
          endedAt: "2026-03-02T14:00:00.000Z",
          durationSeconds: "18000",
        }),
        entry({
          id: "entry-2",
          startedAt: "2026-03-03T09:00:00.000Z",
          endedAt: "2026-03-03T12:00:00.000Z",
          durationSeconds: "10800",
        }),
      ],
      rate: rate("500.00", "day"),
      timeZone: "UTC",
    });
    expect(result).toEqual({ amount: "750.00", currency: "EUR" });
  });

  it("rounds hourly durations with the project rule", () => {
    const result = computeConsumedAmount({
      budget: budget(),
      project: project({
        roundingKind: "step",
        roundingMinutes: 15,
        roundingDirection: "up",
        roundingScope: "entry",
      }),
      entries: [
        entry({
          durationSeconds: "600",
          endedAt: "2026-03-02T09:10:00.000Z",
        }),
      ],
      rate: rate("60.00"),
      timeZone: "UTC",
    });
    expect(result).toEqual({ amount: "15.00", currency: "EUR" });
  });

  it("counts a fixed project once there is billable time", () => {
    const fixed = project({
      billingMode: "fixed",
      fixedAmount: { amount: "500.00", currency: "EUR" },
    });
    expect(
      computeConsumedAmount({
        budget: budget(),
        project: fixed,
        entries: [],
        rate: undefined,
        timeZone: "UTC",
      }),
    ).toEqual({ amount: "0.00", currency: "EUR" });
    expect(
      computeConsumedAmount({
        budget: budget(),
        project: fixed,
        entries: [entry()],
        rate: undefined,
        timeZone: "UTC",
      }),
    ).toEqual({ amount: "500.00", currency: "EUR" });
  });

  it("returns null when a rate is missing or a currency does not match", () => {
    expect(
      computeConsumedAmount({
        budget: budget(),
        project: project(),
        entries: [entry()],
        rate: undefined,
        timeZone: "UTC",
      }),
    ).toBeNull();
    expect(
      computeConsumedAmount({
        budget: budget(),
        project: project(),
        entries: [entry()],
        rate: { rate: { amount: "60.00", currency: "USD" }, unit: "hour", source: "project" },
        timeZone: "UTC",
      }),
    ).toBeNull();
  });
});
