import { describe, expect, it } from "vitest";

import { checkPerfBudget, perfBudgetSchema, routeBundleStatsSchema } from "./perf-budget";

const budget = perfBudgetSchema.parse({
  description: "Test budget",
  defaultBytes: 1_000,
  routes: { "/reports": 2_000 },
});

describe("perfBudgetSchema", () => {
  it("accepts a budget and rejects negative or non-integer sizes", () => {
    expect(budget.routes["/reports"]).toBe(2_000);
    expect(() =>
      perfBudgetSchema.parse({ description: "", defaultBytes: -1, routes: {} }),
    ).toThrow();
    expect(() =>
      perfBudgetSchema.parse({ description: "", defaultBytes: 1.5, routes: {} }),
    ).toThrow();
  });
});

describe("routeBundleStatsSchema", () => {
  it("accepts Next.js route bundle stats and rejects malformed rows", () => {
    expect(
      routeBundleStatsSchema.parse([
        { route: "/", firstLoadUncompressedJsBytes: 500, firstLoadChunkPaths: [".next/a.js"] },
      ]),
    ).toEqual([{ route: "/", firstLoadUncompressedJsBytes: 500 }]);
    expect(() => routeBundleStatsSchema.parse([{ route: "/" }])).toThrow();
  });
});

describe("checkPerfBudget", () => {
  it("uses the route budget when listed and the default otherwise", () => {
    expect(
      checkPerfBudget(budget, [
        { route: "/reports", firstLoadUncompressedJsBytes: 1_500 },
        { route: "/", firstLoadUncompressedJsBytes: 900 },
      ]),
    ).toEqual([
      { route: "/reports", bytes: 1_500, budgetBytes: 2_000, exceededBy: 0 },
      { route: "/", bytes: 900, budgetBytes: 1_000, exceededBy: 0 },
    ]);
  });

  it("flags routes above their budget, including exact boundary equality", () => {
    expect(
      checkPerfBudget(budget, [
        { route: "/reports", firstLoadUncompressedJsBytes: 2_000 },
        { route: "/entries", firstLoadUncompressedJsBytes: 1_001 },
      ]),
    ).toEqual([
      { route: "/reports", bytes: 2_000, budgetBytes: 2_000, exceededBy: 0 },
      { route: "/entries", bytes: 1_001, budgetBytes: 1_000, exceededBy: 1 },
    ]);
  });
});
