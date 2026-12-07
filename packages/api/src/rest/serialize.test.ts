import { decimal, money, price } from "@fairhour/money";
import { describe, expect, it } from "vitest";
import { decodeCursor, encodeCursor, toJsonValue, toPageDto } from "./serialize";

const ID = "11111111-1111-4111-8111-111111111111";

describe("cursor", () => {
  it("round-trips a keyset cursor", () => {
    const cursor = encodeCursor("2026-03-02T08:00:00Z", ID);
    expect(cursor).not.toContain("/");
    expect(decodeCursor(cursor)).toEqual({ startedAt: "2026-03-02T08:00:00Z", id: ID });
  });

  it("rejects malformed JSON and malformed shapes", () => {
    const badJson = Buffer.from("{", "utf8").toString("base64url");
    expect(() => decodeCursor(badJson)).toThrow("not valid base64url JSON");
    const badShape = Buffer.from(JSON.stringify({ startedAt: "x" }), "utf8").toString("base64url");
    expect(() => decodeCursor(badShape)).toThrow("does not match");
  });
});

describe("toJsonValue", () => {
  it("converts domain values to their JSON forms", () => {
    expect(toJsonValue(money(1234n, "EUR"))).toEqual({ amount: "12.34", currency: "EUR" });
    expect(toJsonValue(price("0.4250", "EUR"))).toEqual({ amount: "0.4250", currency: "EUR" });
    expect(toJsonValue(decimal("1.50"))).toBe("1.50");
    expect(toJsonValue(3600n)).toBe("3600");
    expect(toJsonValue(new Date("2026-03-02T08:00:00Z"))).toBe("2026-03-02T08:00:00.000Z");
    expect(toJsonValue([1n, money(1n, "EUR")])).toEqual(["1", { amount: "0.01", currency: "EUR" }]);
    expect(toJsonValue({ a: 1n, b: undefined, c: null })).toEqual({ a: "1", c: null });
    expect(toJsonValue(null)).toBeNull();
    expect(toJsonValue("text")).toBe("text");
  });
});

describe("toPageDto", () => {
  it("converts each item and keeps the cursor", () => {
    expect(toPageDto({ items: [{ amount: money(1n, "EUR") }], nextCursor: "next" })).toEqual({
      items: [{ amount: { amount: "0.01", currency: "EUR" } }],
      nextCursor: "next",
    });
  });
});
