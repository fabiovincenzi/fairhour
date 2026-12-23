import { describe, expect, it } from "vitest";

import { groupEntriesByDay } from "./grouping";
import { makeEntry } from "./test-fixtures";

describe("groupEntriesByDay", () => {
  it("groups entries by local day in the user's time zone", () => {
    const entries = [
      makeEntry({
        id: "late",
        startedAt: "2026-01-05T22:30:00.000Z",
        endedAt: "2026-01-05T23:00:00.000Z",
        durationSeconds: "1800",
      }),
      makeEntry({
        id: "early-next-day",
        startedAt: "2026-01-05T23:30:00.000Z",
        endedAt: "2026-01-06T00:30:00.000Z",
        durationSeconds: "3600",
      }),
    ];
    const groups = groupEntriesByDay(entries, "Europe/Rome", "2026-01-07T00:00:00.000Z");
    expect(groups.map((group) => group.date)).toEqual(["2026-01-05", "2026-01-06"]);
    expect(groups[0]?.entries.map((entry) => entry.id)).toEqual(["late"]);
    expect(groups[0]?.seconds).toBe(1800n);
    expect(groups[1]?.entries.map((entry) => entry.id)).toEqual(["early-next-day"]);
    expect(groups[1]?.seconds).toBe(3600n);
  });

  it("restricts and orders the result by the visible days", () => {
    const entries = [
      makeEntry({
        id: "first",
        startedAt: "2026-01-06T09:00:00.000Z",
        endedAt: "2026-01-06T10:00:00.000Z",
      }),
      makeEntry({
        id: "second",
        startedAt: "2026-01-07T09:00:00.000Z",
        endedAt: "2026-01-07T10:00:00.000Z",
      }),
      makeEntry({
        id: "hidden",
        startedAt: "2026-01-12T09:00:00.000Z",
        endedAt: "2026-01-12T10:00:00.000Z",
      }),
    ];
    const groups = groupEntriesByDay(entries, "UTC", "2026-01-13T00:00:00.000Z", [
      "2026-01-07",
      "2026-01-06",
      "2026-01-05",
    ]);
    expect(groups.map((group) => group.date)).toEqual(["2026-01-06", "2026-01-07"]);
    expect(groupEntriesByDay([], "UTC", "2026-01-13T00:00:00.000Z")).toEqual([]);
  });

  it("assigns a running entry to its start day and measures it up to now", () => {
    const entries = [
      makeEntry({
        id: "running",
        startedAt: "2026-01-05T23:30:00.000Z",
        endedAt: null,
        durationSeconds: "0",
      }),
    ];
    const groups = groupEntriesByDay(entries, "UTC", "2026-01-06T01:00:00.000Z");
    expect(groups).toHaveLength(1);
    expect(groups[0]?.date).toBe("2026-01-05");
    expect(groups[0]?.seconds).toBe(5400n);
  });
});
