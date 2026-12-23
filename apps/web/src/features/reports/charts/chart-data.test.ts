import { describe, expect, it } from "vitest";

import {
  decimalToChartPercent,
  formatChartNumber,
  formatChartPercent,
  moneyDtoToChartNumber,
  secondsToChartHours,
  timeGroupByFor,
} from "./chart-data";

describe("chart data helpers", () => {
  it("converts seconds to chart hours and keeps invalid values at zero", () => {
    expect(secondsToChartHours("7200")).toBe(2);
    expect(secondsToChartHours("not-a-number")).toBe(0);
  });

  it("converts money DTOs to major units for a chart coordinate", () => {
    expect(moneyDtoToChartNumber({ amount: "12.34", currency: "EUR" })).toBe(12.34);
    expect(moneyDtoToChartNumber({ amount: "500", currency: "JPY" })).toBe(500);
  });

  it("converts decimal ratios to percentages", () => {
    expect(decimalToChartPercent("0.6250")).toBe(62.5);
    expect(decimalToChartPercent("not-a-decimal")).toBe(0);
  });

  it("formats chart values with the active locale", () => {
    expect(formatChartNumber(12.345, "en")).toBe("12.35");
    expect(formatChartNumber("x", "en")).toBe("x");
    expect(formatChartPercent(150, "en")).toBe("150%");
    expect(formatChartPercent("x", "en")).toBe("x");
  });

  it("uses the time groupings and falls back to days for other dimensions", () => {
    expect(timeGroupByFor("day")).toBe("day");
    expect(timeGroupByFor("week")).toBe("week");
    expect(timeGroupByFor("month")).toBe("month");
    expect(timeGroupByFor("client")).toBe("day");
    expect(timeGroupByFor("project")).toBe("day");
    expect(timeGroupByFor("tag")).toBe("day");
  });
});
