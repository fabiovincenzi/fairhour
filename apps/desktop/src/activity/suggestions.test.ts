import { describe, expect, it } from "vitest";

import type { ActivityCategory, ActivitySample } from "./model";
import {
  DEFAULT_MERGE_GAP_SECONDS,
  DEFAULT_MINIMUM_SUGGESTION_SECONDS,
  buildSuggestions,
} from "./suggestions";

const BASE = Date.UTC(2026, 4, 1, 9, 0, 0);

function iso(minutes: number): string {
  return new Date(BASE + minutes * 60_000).toISOString();
}

function sample(
  startMinutes: number,
  endMinutes: number,
  app = "Figma",
  category: ActivityCategory = "design",
): ActivitySample {
  return {
    app: { name: app },
    category,
    startedAt: iso(startMinutes),
    endedAt: iso(endMinutes),
  };
}

describe("buildSuggestions", () => {
  it("returns nothing without samples", () => {
    expect(buildSuggestions([])).toEqual([]);
  });

  it("turns a long enough sample into a suggestion", () => {
    const suggestions = buildSuggestions([sample(0, 30)]);

    expect(suggestions).toHaveLength(1);
    expect(suggestions[0]).toMatchObject({
      app: { name: "Figma" },
      category: "design",
      startedAt: iso(0),
      endedAt: iso(30),
      durationSeconds: 30 * 60,
    });
  });

  it("merges consecutive samples of the same app within the gap", () => {
    const suggestions = buildSuggestions([sample(0, 10), sample(12, 20)]);

    expect(suggestions).toHaveLength(1);
    expect(suggestions[0]?.startedAt).toBe(iso(0));
    expect(suggestions[0]?.endedAt).toBe(iso(20));
    expect(suggestions[0]?.durationSeconds).toBe(20 * 60);
  });

  it("keeps visits separated by more than the merge gap apart", () => {
    const gap = DEFAULT_MERGE_GAP_SECONDS + 1;
    const suggestions = buildSuggestions([sample(0, 10), sample(10 + gap, 20 + gap)]);

    expect(suggestions).toHaveLength(2);
    expect(suggestions.map((item) => item.durationSeconds)).toEqual([10 * 60, 10 * 60]);
  });

  it("does not merge different apps or categories", () => {
    const suggestions = buildSuggestions([
      sample(0, 10, "Figma"),
      sample(10, 20, "Visual Studio Code", "ide"),
    ]);

    expect(suggestions.map((item) => item.app.name)).toEqual(["Figma", "Visual Studio Code"]);
  });

  it("ignores apps outside the work categories", () => {
    expect(buildSuggestions([sample(0, 60, "Slack", "other")])).toEqual([]);
  });

  it("drops ranges shorter than the minimum", () => {
    const tooShort = DEFAULT_MINIMUM_SUGGESTION_SECONDS / 60 - 1;
    expect(buildSuggestions([sample(0, tooShort)])).toEqual([]);
    expect(buildSuggestions([sample(0, tooShort)], { minimumSeconds: 0 })).toHaveLength(1);
  });

  it("sorts samples before merging them", () => {
    const suggestions = buildSuggestions([sample(12, 20), sample(0, 10)]);

    expect(suggestions).toHaveLength(1);
    expect(suggestions[0]?.startedAt).toBe(iso(0));
    expect(suggestions[0]?.endedAt).toBe(iso(20));
  });

  it("honours custom merge and minimum options", () => {
    const suggestions = buildSuggestions([sample(0, 10), sample(15, 20)], {
      mergeGapSeconds: 10 * 60,
      minimumSeconds: 20 * 60,
    });

    expect(suggestions).toHaveLength(1);
    expect(suggestions[0]?.durationSeconds).toBe(20 * 60);
  });

  it("skips zero-length, backwards and invalid ranges", () => {
    const invalid = [
      sample(10, 10),
      sample(20, 15),
      { ...sample(30, 40), startedAt: "not-a-date" },
      { ...sample(30, 40), endedAt: "not-a-date" },
    ];

    expect(buildSuggestions(invalid, { minimumSeconds: 0 })).toEqual([]);
  });

  it("gives each suggestion a stable identifier", () => {
    const first = buildSuggestions([sample(0, 30)]);
    const second = buildSuggestions([sample(0, 30)]);

    expect(first[0]?.id).toBe(second[0]?.id);
    expect(first[0]?.id).not.toBe(first[0] ? buildSuggestions([sample(0, 31)])[0]?.id : "");
  });
});
