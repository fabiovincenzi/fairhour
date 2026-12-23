import { describe, expect, it } from "vitest";

import { formatMoneyAmount, trimDecimal } from "./format";

describe("client format helpers", () => {
  it("trims insignificant zeros from decimal strings", () => {
    expect(trimDecimal("75.50000000")).toBe("75.5");
    expect(trimDecimal("90.00000000")).toBe("90");
    expect(trimDecimal("1500.00")).toBe("1500");
    expect(trimDecimal("0.00")).toBe("0");
  });

  it("formats amounts with the currency's usual decimals", () => {
    expect(formatMoneyAmount("75.50000000", "USD", "en")).toContain("75.50");
    expect(formatMoneyAmount("90.00000000", "USD", "en")).toContain("90.00");
    expect(formatMoneyAmount("1500", "EUR", "en")).toContain("1,500.00");
  });

  it("falls back to a plain amount when the currency is unknown", () => {
    expect(formatMoneyAmount("10.00", "XXX", "en")).toBe("10 XXX");
  });
});
