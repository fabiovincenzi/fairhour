import { describe, expect, it } from "vitest";

import { formatGroupLabel, summarizeReport } from "./totals";
import type { ReportGroupDto } from "./types";

const group = (overrides: Partial<ReportGroupDto> = {}): ReportGroupDto => ({
  key: "2026-03-29",
  label: null,
  seconds: "7200",
  billableSeconds: "3600",
  amounts: [{ amount: "80.00", currency: "EUR" }],
  ...overrides,
});

describe("summarizeReport", () => {
  it("sums exact seconds and amounts per currency without converting", () => {
    const totals = summarizeReport([
      group(),
      group({
        key: "2026-03-30",
        seconds: "1800",
        billableSeconds: "1800",
        amounts: [
          { amount: "25.50", currency: "EUR" },
          { amount: "10.00", currency: "USD" },
        ],
      }),
    ]);

    expect(totals.seconds).toBe(9000n);
    expect(totals.billableSeconds).toBe(5400n);
    expect(totals.amounts.map((amount) => `${amount.amount}:${amount.currency}`)).toEqual([
      "10550:EUR",
      "1000:USD",
    ]);
  });

  it("returns zero totals for an empty report", () => {
    expect(summarizeReport([])).toEqual({ seconds: 0n, billableSeconds: 0n, amounts: [] });
  });
});

describe("formatGroupLabel", () => {
  it("uses the label of a named dimension and translates unassigned", () => {
    expect(formatGroupLabel({ key: "client-1", label: "Acme" }, "client", "en", "None")).toBe(
      "Acme",
    );
    expect(formatGroupLabel({ key: "unassigned", label: null }, "tag", "en", "None")).toBe("None");
    expect(formatGroupLabel({ key: "2026-W13", label: null }, "week", "en", "None")).toBe(
      "2026 W13",
    );
  });

  it("formats day and month keys without shifting the date", () => {
    expect(formatGroupLabel({ key: "2026-03-29", label: null }, "day", "en", "None")).toContain(
      "2026",
    );
    expect(formatGroupLabel({ key: "2026-03", label: null }, "month", "en", "None")).toContain(
      "2026",
    );
  });
});
