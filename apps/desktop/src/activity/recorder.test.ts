import { describe, expect, it } from "vitest";

import type { ActivitySample, FrontmostApp } from "./model";
import { recordFrontmost } from "./recorder";
import { DEFAULT_MERGE_GAP_SECONDS } from "./suggestions";
import type { ActivityState } from "./store";

const BASE = Date.UTC(2026, 4, 1, 9, 0, 0);

function iso(minutes: number): string {
  return new Date(BASE + minutes * 60_000).toISOString();
}

function app(name: string, identifier?: string): FrontmostApp {
  return identifier === undefined ? { name } : { name, identifier };
}

function state(enabled: boolean, samples: ActivitySample[] = []): ActivityState {
  return { enabled, samples };
}

function sample(startMinutes: number, endMinutes: number, name = "Figma"): ActivitySample {
  return {
    app: { name },
    category: "design",
    startedAt: iso(startMinutes),
    endedAt: iso(endMinutes),
  };
}

describe("recordFrontmost", () => {
  it("does nothing when collection is off", () => {
    const initial = state(false);
    expect(recordFrontmost(initial, app("Figma"), iso(0))).toBe(initial);
  });

  it("does nothing when the clock is not a valid timestamp", () => {
    const initial = state(true);
    expect(recordFrontmost(initial, app("Figma"), "not-a-date")).toBe(initial);
  });

  it("starts a sample for a recognised work app", () => {
    const next = recordFrontmost(state(true), app("Figma"), iso(0));

    expect(next.samples).toEqual([
      {
        app: { name: "Figma" },
        category: "design",
        startedAt: iso(0),
        endedAt: iso(0),
      },
    ]);
  });

  it("extends the last sample when the same app stays in front", () => {
    const next = recordFrontmost(state(true, [sample(0, 0)]), app("Figma"), iso(1));

    expect(next.samples).toEqual([sample(0, 1)]);
  });

  it("leaves the state untouched when the timestamp has not advanced", () => {
    const initial = state(true, [sample(0, 5)]);
    expect(recordFrontmost(initial, app("Figma"), iso(5))).toBe(initial);
  });

  it("starts a new sample after a gap longer than the merge window", () => {
    const gap = DEFAULT_MERGE_GAP_SECONDS + 1;
    const next = recordFrontmost(state(true, [sample(0, 1)]), app("Figma"), iso(1 + gap));

    expect(next.samples).toEqual([sample(0, 1), sample(1 + gap, 1 + gap)]);
  });

  it("starts a new sample for a different app", () => {
    const next = recordFrontmost(
      state(true, [sample(0, 1, "Figma")]),
      app("Visual Studio Code", "com.microsoft.VSCode"),
      iso(2),
    );

    expect(next.samples).toEqual([
      sample(0, 1, "Figma"),
      {
        app: { name: "Visual Studio Code", identifier: "com.microsoft.VSCode" },
        category: "ide",
        startedAt: iso(2),
        endedAt: iso(2),
      },
    ]);
  });

  it("uses a custom merge gap", () => {
    const initial = state(true, [sample(0, 1)]);
    const next = recordFrontmost(initial, app("Figma"), iso(6), { mergeGapSeconds: 10 * 60 });

    expect(next.samples).toEqual([sample(0, 6)]);
  });

  it("keeps the last sample at its last in-front time when no app is reported", () => {
    const next = recordFrontmost(state(true, [sample(0, 1)]), null, iso(3));

    expect(next.samples).toEqual([sample(0, 1)]);
  });

  it("ignores a missing app when there is no history", () => {
    const initial = state(true);
    expect(recordFrontmost(initial, null, iso(3))).toBe(initial);
  });

  it("keeps the last sample when another, non-work app comes forward", () => {
    const next = recordFrontmost(state(true, [sample(0, 1)]), app("Slack"), iso(4));

    expect(next.samples).toEqual([sample(0, 1)]);
  });

  it("does not grow the last sample across consecutive non-work polls", () => {
    const initial = state(true, [sample(0, 1)]);
    const firstNonWork = recordFrontmost(initial, app("Slack"), iso(4));
    const secondNonWork = recordFrontmost(firstNonWork, app("Google Chrome"), iso(20));

    expect(secondNonWork.samples).toEqual([sample(0, 1)]);
  });

  it("does not move the end backwards when the clock jumps back", () => {
    const initial = state(true, [sample(0, 10)]);
    expect(recordFrontmost(initial, null, iso(5))).toBe(initial);
    expect(recordFrontmost(initial, app("Figma"), iso(5))).toBe(initial);
  });
});
