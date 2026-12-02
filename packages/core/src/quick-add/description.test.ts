import { describe, expect, it } from "vitest";
import { cleanDescription } from "./description";
import type { Span } from "./scan";

const piece = (text: string): Span => ({ start: 0, end: text.length, text });

describe("cleanDescription", () => {
  it.each([
    [[], ""],
    [["review"], "review"],
    [["  review  "], "review"],
    [["review", "the  plan"], "review the plan"],
    [[", - review,"], "review"],
    [["- review, ", " 2 ; "], "review, 2"],
    [[" \t\n"], ""],
    [["–—:;,-"], ""],
    [["a - b"], "a - b"],
  ])("%j -> %j", (pieces, expected) => {
    expect(cleanDescription(pieces.map(piece))).toBe(expected);
  });

  it("is linear: 100 kB of separators with a letter at the end", () => {
    // The old `/^[\s,;:\-–—]+|[\s,;:\-–—]+$/` regex took 5.7 s on ", ".repeat(50_000) + "x".
    const tails = [`${", ".repeat(50_000)}x`, `x${", ".repeat(50_000)}`, ", ".repeat(50_000)];
    expect(tails.map((tail) => cleanDescription([piece(tail)]))).toEqual(["x", "x", ""]);

    // A ratio of timings, so a slow or busy CI runner is not a failure on its own: 4 times the
    // input is about 4 times the work for a single pass, and about 16 times for the quadratic regex
    // this guards against. Runs alternate and each side keeps its fastest run, so a burst of load
    // or a garbage collection cannot inflate one of them; a fresh attempt re-measures an overloaded
    // machine, as in the overlaps complexity test.
    const clean = (repeats: number): string =>
      cleanDescription([piece(`${", ".repeat(repeats)}x`)]);
    const timeOnce = (repeats: number): number => {
      const started = performance.now();
      clean(repeats);
      return performance.now() - started;
    };
    const small = 25_000;
    const large = 100_000;
    const measureRatio = (): number => {
      timeOnce(small); // warm up the JIT and the regex engine
      timeOnce(large);
      let fastestSmall = Infinity;
      let fastestLarge = Infinity;
      for (let run = 0; run < 5; run++) {
        fastestSmall = Math.min(fastestSmall, timeOnce(small));
        fastestLarge = Math.min(fastestLarge, timeOnce(large));
      }
      return fastestLarge / fastestSmall;
    };
    const bound = 10;
    const ratios: number[] = [];
    for (let attempt = 0; attempt < 3 && !ratios.some((ratio) => ratio < bound); attempt++) {
      ratios.push(measureRatio());
    }
    expect(Math.min(...ratios)).toBeLessThan(bound);
  });
});
