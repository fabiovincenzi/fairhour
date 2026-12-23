import { describe, expect, it } from "vitest";

import {
  defaultReportFilters,
  filtersToSearchParams,
  parseReportFilters,
  presetRange,
  reportQueryInput,
} from "./filters";

const clientId = "00000000-0000-4000-8000-000000000001";
const projectId = "00000000-0000-4000-8000-000000000002";
const taskId = "00000000-0000-4000-8000-000000000003";
const tagA = "00000000-0000-4000-8000-000000000004";
const tagB = "00000000-0000-4000-8000-000000000005";

describe("presetRange", () => {
  it("computes day, week and month ranges from a local date", () => {
    expect(presetRange("day", "2026-12-23")).toEqual({ from: "2026-12-23", to: "2026-12-23" });
    expect(presetRange("week", "2026-12-23")).toEqual({ from: "2026-12-21", to: "2026-12-27" });
    expect(presetRange("month", "2026-12-23")).toEqual({ from: "2026-12-01", to: "2026-12-31" });
  });

  it("handles leap-year February", () => {
    expect(presetRange("month", "2024-02-10")).toEqual({ from: "2024-02-01", to: "2024-02-29" });
  });
});

describe("parseReportFilters", () => {
  it("defaults to the current week grouped by day", () => {
    const filters = parseReportFilters(new URLSearchParams(), "2026-12-23");
    expect(filters).toEqual(defaultReportFilters("2026-12-23"));
    expect(filters.period).toBe("week");
    expect(filters.from).toBe("2026-12-21");
    expect(filters.to).toBe("2026-12-27");
    expect(filters.groupBy).toBe("day");
    expect(filters.billable).toBe("all");
  });

  it("reads explicit ranges, filters and tags from the URL", () => {
    const params = new URLSearchParams({
      period: "custom",
      from: "2026-03-01",
      to: "2026-03-31",
      groupBy: "project",
      clientId,
      projectId,
      taskId,
      billable: "false",
    });
    params.append("tag", tagA);
    params.append("tag", tagA);
    params.append("tag", tagB);
    params.append("tag", "not-a-uuid");

    const filters = parseReportFilters(params, "2026-12-23");
    expect(filters).toEqual({
      period: "custom",
      from: "2026-03-01",
      to: "2026-03-31",
      groupBy: "project",
      clientId,
      projectId,
      taskId,
      tagIds: [tagA, tagB],
      billable: "nonBillable",
    });
  });

  it("treats an explicit range without a period as a custom range", () => {
    const filters = parseReportFilters(
      new URLSearchParams({ from: "2026-01-10", to: "2026-01-20" }),
      "2026-12-23",
    );
    expect(filters.period).toBe("custom");
    expect(filters.from).toBe("2026-01-10");
    expect(filters.to).toBe("2026-01-20");
  });

  it("ignores malformed values and falls back to the preset range", () => {
    const filters = parseReportFilters(
      new URLSearchParams({
        period: "month",
        from: "2026-02-30",
        to: "2026-03-01",
        groupBy: "unknown",
        clientId: "bad",
        projectId: "bad",
        taskId: "bad",
        billable: "maybe",
      }),
      "2026-12-23",
    );
    expect(filters.from).toBe("2026-12-01");
    expect(filters.to).toBe("2026-12-31");
    expect(filters.groupBy).toBe("day");
    expect(filters.clientId).toBeNull();
    expect(filters.projectId).toBeNull();
    expect(filters.taskId).toBeNull();
    expect(filters.billable).toBe("all");
  });

  it("preserves a reversed explicit range instead of resetting it", () => {
    const filters = parseReportFilters(
      new URLSearchParams({ period: "week", from: "2026-04-10", to: "2026-04-01" }),
      "2026-12-23",
    );
    expect(filters.from).toBe("2026-04-10");
    expect(filters.to).toBe("2026-04-01");
  });
});

describe("filtersToSearchParams", () => {
  it("round-trips every filter", () => {
    const original = {
      period: "custom" as const,
      from: "2026-03-01",
      to: "2026-03-31",
      groupBy: "tag" as const,
      clientId,
      projectId,
      taskId,
      tagIds: [tagA, tagB],
      billable: "billable" as const,
    };
    const params = filtersToSearchParams(original);
    expect(params.getAll("tag")).toEqual([tagA, tagB]);
    expect(params.get("billable")).toBe("true");
    expect(parseReportFilters(params, "2026-12-23")).toEqual(original);
  });

  it("omits inactive optional filters", () => {
    const params = filtersToSearchParams(defaultReportFilters("2026-12-23"));
    expect(params.has("clientId")).toBe(false);
    expect(params.has("projectId")).toBe(false);
    expect(params.has("taskId")).toBe(false);
    expect(params.has("tag")).toBe(false);
    expect(params.has("billable")).toBe(false);
    expect(params.get("from")).toBe("2026-12-21");
    expect(params.get("to")).toBe("2026-12-27");
  });
});

describe("reportQueryInput", () => {
  it("maps filters to the API input and omits empty ones", () => {
    expect(
      reportQueryInput({
        period: "custom",
        from: "2026-03-01",
        to: "2026-03-31",
        groupBy: "client",
        clientId,
        projectId: null,
        taskId: null,
        tagIds: [],
        billable: "all",
      }),
    ).toEqual({
      from: "2026-03-01",
      to: "2026-03-31",
      groupBy: "client",
      clientId,
    });

    expect(
      reportQueryInput({
        period: "custom",
        from: "2026-03-01",
        to: "2026-03-31",
        groupBy: "member",
        clientId: null,
        projectId,
        taskId,
        tagIds: [tagA],
        billable: "nonBillable",
      }),
    ).toEqual({
      from: "2026-03-01",
      to: "2026-03-31",
      groupBy: "member",
      projectId,
      taskId,
      tagIds: [tagA],
      billable: false,
    });
  });
});
