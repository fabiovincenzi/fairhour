import { describe, expect, it } from "vitest";

import {
  compareDecimalStrings,
  formatLocalDate,
  formatMoneyAmount,
  formatRateAmount,
  formatRateWithUnit,
  formatSecondsAsHours,
  formatThresholdPercent,
  groupProjectsByClient,
  isPositiveDecimal,
  parseHoursToSeconds,
  parseThresholds,
  rateUnitForProject,
  trimDecimal,
} from "./format";
import type { ClientDto, ProjectDto } from "./types";

function project(overrides: Partial<ProjectDto>): ProjectDto {
  return {
    id: "p1",
    workspaceId: "w1",
    clientId: "c1",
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

function client(id: string, name: string): ClientDto {
  return { id, name, archivedAt: null } as unknown as ClientDto;
}

describe("decimal and duration helpers", () => {
  it("trims insignificant decimal zeros", () => {
    expect(trimDecimal("60.00000000")).toBe("60");
    expect(trimDecimal("001.5000")).toBe("1.5");
    expect(trimDecimal("0.000")).toBe("0");
    expect(trimDecimal("-2.50")).toBe("-2.5");
  });

  it("parses decimal hours into whole seconds without floating point", () => {
    expect(parseHoursToSeconds("1.5")).toBe(5400n);
    expect(parseHoursToSeconds("0.5")).toBe(1800n);
    expect(parseHoursToSeconds("0.01")).toBe(36n);
    expect(parseHoursToSeconds(" 2 ")).toBe(7200n);
    expect(parseHoursToSeconds("0.001")).toBeNull();
    expect(parseHoursToSeconds("")).toBeNull();
    expect(parseHoursToSeconds("-1")).toBeNull();
    expect(parseHoursToSeconds("abc")).toBeNull();
  });

  it("formats seconds as trimmed decimal hours", () => {
    expect(formatSecondsAsHours(5400n)).toBe("1.5");
    expect(formatSecondsAsHours(3600n)).toBe("1");
    expect(formatSecondsAsHours(0n)).toBe("0");
  });

  it("compares and validates decimal strings exactly", () => {
    expect(compareDecimalStrings("1.5", "1.50")).toBe(0);
    expect(compareDecimalStrings("0.8", "1")).toBe(-1);
    expect(compareDecimalStrings("10.01", "10")).toBe(1);
    expect(compareDecimalStrings("bad", "1")).toBeNull();
    expect(isPositiveDecimal("0.0001")).toBe(true);
    expect(isPositiveDecimal("0")).toBe(false);
  });

  it("parses thresholds and formats them as exact percentages", () => {
    expect(parseThresholds("0.8, 1")).toEqual(["0.8", "1"]);
    expect(parseThresholds("")).toBeNull();
    expect(parseThresholds("0.8, -1")).toBeNull();
    expect(parseThresholds("0, 1")).toBeNull();
    expect(formatThresholdPercent("0.8")).toBe("80%");
    expect(formatThresholdPercent("1")).toBe("100%");
    expect(formatThresholdPercent("0.125")).toBe("12.5%");
  });
});

describe("display formatting", () => {
  it("formats money and rates in the given locale", () => {
    expect(formatMoneyAmount("1500.00", "EUR", "en-US")).toContain("1,500.00");
    expect(formatMoneyAmount("1500.00", "EUR", "en-US")).toContain("€");
    const rate = formatRateAmount("60.00000000", "EUR", "en-US");
    expect(rate).toContain("60");
    expect(rate).not.toContain("60.00");
  });

  it("adds the translated unit suffix to a rate", () => {
    expect(formatRateWithUnit("€60", "hour", { hour: "/h", day: "/d" })).toBe("€60/h");
    expect(formatRateWithUnit("€500", "day", { hour: "/h", day: "/d" })).toBe("€500/d");
  });

  it("formats an ISO date in UTC without shifting the day", () => {
    expect(formatLocalDate("2026-02-01", "en-US")).toBe("Feb 1, 2026");
    expect(formatLocalDate("not-a-date", "en-US")).toBe("not-a-date");
  });

  it("maps billing modes to the rate unit", () => {
    expect(rateUnitForProject(project({ billingMode: "hourly" }))).toBe("hour");
    expect(rateUnitForProject(project({ billingMode: "fixed" }))).toBe("hour");
    expect(rateUnitForProject(project({ billingMode: "day-rate" }))).toBe("day");
  });
});

describe("groupProjectsByClient", () => {
  it("groups projects by client ordered by name with unknown clients last", () => {
    const projects = [
      project({ id: "p1", clientId: "c2", name: "Beta project" }),
      project({ id: "p2", clientId: "c1", name: "Alpha project" }),
      project({ id: "p3", clientId: "missing", name: "Orphan project" }),
    ];
    const groups = groupProjectsByClient(projects, [client("c2", "Zeta"), client("c1", "Alpha")]);
    expect(groups.map((group) => group.clientId)).toEqual(["c1", "c2", "missing"]);
    expect(groups[0]?.projects.map((item) => item.id)).toEqual(["p2"]);
    expect(groups[1]?.client?.name).toBe("Zeta");
    expect(groups[2]?.client).toBeUndefined();
  });
});
