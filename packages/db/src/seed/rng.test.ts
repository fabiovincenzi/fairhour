import { describe, expect, it } from "vitest";
import { createSeededRandom } from "./rng.ts";

describe("createSeededRandom", () => {
  it("produces the same sequence for the same string or numeric seed", () => {
    const first = createSeededRandom("fairhour");
    const second = createSeededRandom("fairhour");
    const values = Array.from({ length: 20 }, () => first.next());
    expect(Array.from({ length: 20 }, () => second.next())).toEqual(values);

    const numericFirst = createSeededRandom(42);
    const numericSecond = createSeededRandom(42);
    expect(Array.from({ length: 10 }, () => numericFirst.next())).toEqual(
      Array.from({ length: 10 }, () => numericSecond.next()),
    );
  });

  it("produces a different sequence for a different seed", () => {
    const first = createSeededRandom("seed-a");
    const second = createSeededRandom("seed-b");
    expect(Array.from({ length: 5 }, () => first.next())).not.toEqual(
      Array.from({ length: 5 }, () => second.next()),
    );
  });

  it("returns numbers in [0, 1) and integers within the inclusive bounds", () => {
    const rng = createSeededRandom(2026);
    for (let index = 0; index < 200; index += 1) {
      const value = rng.next();
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
      const integer = rng.integer(3, 7);
      expect(integer).toBeGreaterThanOrEqual(3);
      expect(integer).toBeLessThanOrEqual(7);
      expect(Number.isInteger(integer)).toBe(true);
      expect(rng.integer(5, 5)).toBe(5);
    }
  });

  it("picks only elements of the list and is deterministic", () => {
    const items = ["alpha", "beta", "gamma"] as const;
    const first = createSeededRandom("pick");
    const second = createSeededRandom("pick");
    const picks = Array.from({ length: 30 }, () => first.pick(items));
    expect(Array.from({ length: 30 }, () => second.pick(items))).toEqual(picks);
    for (const pick of picks) expect(items).toContain(pick);
  });

  it("handles chance boundaries and rejects invalid arguments", () => {
    const rng = createSeededRandom(1);
    expect(rng.chance(0)).toBe(false);
    expect(rng.chance(1)).toBe(true);
    expect(() => rng.integer(5, 2)).toThrow(RangeError);
    expect(() => rng.integer(1.5, 3)).toThrow(RangeError);
    expect(() => rng.pick([])).toThrow(RangeError);
    expect(() => rng.chance(1.1)).toThrow(RangeError);
    expect(() => rng.chance(-0.1)).toThrow(RangeError);
    expect(() => createSeededRandom(Number.NaN)).toThrow(RangeError);
    expect(() => createSeededRandom(Number.POSITIVE_INFINITY)).toThrow(RangeError);
  });
});
