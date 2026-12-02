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

  // A ratio of timings, not an absolute budget, so a machine busy with the other test runs of the
  // Turborepo task does not make a linear implementation look quadratic. The old
  // `/^[\s,;:\-–—]+|[\s,;:\-–—]+$/` regex took 5.7 s on ", ".repeat(50_000) + "x".
  it("scales linearly with the length of the separators", { timeout: 120_000 }, () => {
    const tails = (repeats: number): string[] => [
      `${", ".repeat(repeats)}x`,
      `x${", ".repeat(repeats)}`,
      ", ".repeat(repeats),
    ];
    const timeOnce = (repeats: number): number => {
      const started = performance.now();
      const cleaned = tails(repeats).map((tail) => cleanDescription([piece(tail)]));
      expect(cleaned[0]).toBe("x");
      expect(cleaned[1]).toBe("x");
      expect(cleaned[2]).toBe("");
      return performance.now() - started;
    };
    const small = 10_000;
    const large = 40_000;
    // Four times the input: about four times the work when the implementation is linear and about
    // sixteen times when it is quadratic, so the bound leaves room on both sides.
    const bound = 8;
    // The cost of the large input over the cost of the small one. Runs alternate between the two
    // and each side keeps its fastest run, so a burst of load or a garbage collection hits both
    // sides alike and cannot inflate one of them.
    const measureRatio = (): number => {
      timeOnce(small);
      timeOnce(large);
      let fastestSmall = Infinity;
      let fastestLarge = Infinity;
      for (let run = 0; run < 7; run++) {
        fastestSmall = Math.min(fastestSmall, timeOnce(small));
        fastestLarge = Math.min(fastestLarge, timeOnce(large));
      }
      return fastestLarge / fastestSmall;
    };
    // A quadratic implementation stays over the bound in every attempt; only a machine that stays
    // overloaded for the whole attempt can push a linear one over it, and a fresh attempt then
    // measures it again.
    const ratios: number[] = [];
    for (let attempt = 0; attempt < 3 && !ratios.some((ratio) => ratio < bound); attempt++) {
      ratios.push(measureRatio());
    }
    expect(Math.min(...ratios)).toBeLessThan(bound);
  });
});
