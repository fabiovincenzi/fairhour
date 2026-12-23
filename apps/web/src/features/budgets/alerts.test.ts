import { describe, expect, it } from "vitest";

import { consumedIncreased, newlyCrossedThresholds, reachesFullBudget } from "./alerts";
import type { BudgetStatusDto } from "./types";

function hoursStatus(consumed: string, budget = "360000"): BudgetStatusDto {
  const remaining = BigInt(budget) - BigInt(consumed);
  return {
    kind: "hours",
    budget,
    consumed,
    remaining: remaining.toString(),
    ratio: "0.0000",
    crossed: [],
  };
}

function amountStatus(consumed: string, budget = "1000.00"): BudgetStatusDto {
  return {
    kind: "amount",
    budget: { amount: budget, currency: "EUR" },
    consumed: { amount: consumed, currency: "EUR" },
    remaining: { amount: "0.00", currency: "EUR" },
    ratio: "0.0000",
    crossed: [],
  };
}

describe("newlyCrossedThresholds", () => {
  it("returns only thresholds that were not crossed before", () => {
    expect(newlyCrossedThresholds([], ["0.8000"])).toEqual(["0.8000"]);
    expect(newlyCrossedThresholds(["0.8000"], ["0.8000", "1.0000"])).toEqual(["1.0000"]);
    expect(newlyCrossedThresholds(["0.8000", "1.0000"], ["0.8000", "1.0000"])).toEqual([]);
  });

  it("compares thresholds by value, not by their trailing zeros", () => {
    expect(newlyCrossedThresholds(["0.8"], ["0.8000"])).toEqual([]);
  });
});

describe("consumedIncreased", () => {
  it("detects growing consumption for the same budget", () => {
    expect(consumedIncreased(hoursStatus("180000"), hoursStatus("216000"))).toBe(true);
    expect(consumedIncreased(hoursStatus("216000"), hoursStatus("180000"))).toBe(false);
    expect(consumedIncreased(hoursStatus("180000"), hoursStatus("180000"))).toBe(false);
    expect(consumedIncreased(amountStatus("800.00"), amountStatus("900.00"))).toBe(true);
    expect(consumedIncreased(amountStatus("900.00"), amountStatus("800.00"))).toBe(false);
  });

  it("does not alert when the budget itself or its kind changed", () => {
    expect(
      consumedIncreased(hoursStatus("180000", "360000"), hoursStatus("216000", "400000")),
    ).toBe(false);
    expect(consumedIncreased(hoursStatus("180000"), amountStatus("900.00"))).toBe(false);
  });
});

describe("reachesFullBudget", () => {
  it("treats thresholds at or above 1 as the whole budget", () => {
    expect(reachesFullBudget("0.8")).toBe(false);
    expect(reachesFullBudget("1")).toBe(true);
    expect(reachesFullBudget("1.2")).toBe(true);
  });
});
