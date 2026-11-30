import { money } from "@fairhour/money";
import { describe, expect, it } from "vitest";

import {
  formatAmount,
  formatDuration,
  formatEntryDate,
  formatLocalDate,
  formatPeriod,
} from "./format";

/** ICU versions disagree on U+00A0/U+202F; the digits and symbols are what matter here. */
function plain(value: string): string {
  return value.replace(/[\u00a0\u202f]/g, " ");
}

describe("formatEntryDate", () => {
  it("renders the instant in the requested time zone", () => {
    const instant = "2026-03-02T23:30:00Z";
    expect(formatEntryDate(instant, "en-GB", "Europe/Rome")).toContain("03");
    expect(formatEntryDate(instant, "en-GB", "UTC")).toContain("02");
  });

  it("uses the document language", () => {
    const instant = "2026-03-02T08:00:00Z";
    expect(formatEntryDate(instant, "en-GB", "UTC")).toMatch(/Mar/);
    expect(formatEntryDate(instant, "it-IT", "UTC")).toMatch(/mar/);
  });
});

describe("formatLocalDate and formatPeriod", () => {
  it("does not shift a local date into the previous day", () => {
    expect(formatLocalDate("2026-03-01", "en-GB")).toBe("01 Mar 2026");
  });

  it("joins both ends of the period with an en dash", () => {
    expect(formatPeriod({ from: "2026-03-01", to: "2026-03-31" }, "en-GB")).toBe(
      "01 Mar 2026 – 31 Mar 2026",
    );
    expect(formatPeriod({ from: "2026-03-01", to: "2026-03-31" }, "it-IT")).toContain("mar");
  });
});

describe("formatAmount", () => {
  it.each([
    ["en-GB", "€1,234.56"],
    // Italian does not group four-digit numbers (minimumGroupingDigits is 2).
    ["it-IT", "1234,56 €"],
    ["en-US", "€1,234.56"],
  ])("formats %s as %s", (locale, expected) => {
    expect(plain(formatAmount(money(123456n, "EUR"), locale))).toBe(expected);
  });

  it("keeps the currency's ISO decimals", () => {
    expect(plain(formatAmount(money(1234567n, "JPY"), "en-US"))).toBe("¥1,234,567");
  });
});

describe("formatDuration", () => {
  it.each([
    [0, "0 min"],
    [30, "30 s"],
    [1800, "30 min"],
    [3600, "1 h"],
    [5400, "1 h 30 min"],
    [5401, "1 h 30 min"],
  ])("formats %s seconds as %s", (seconds, expected) => {
    expect(formatDuration(seconds, "en-GB")).toBe(expected);
  });

  it("uses the Italian labels", () => {
    expect(formatDuration(5400, "it-IT")).toBe("1 h 30 min");
  });
});
