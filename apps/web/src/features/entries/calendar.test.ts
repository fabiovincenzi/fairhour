import { describe, expect, it } from "vitest";

import {
  MINUTES_PER_DAY,
  buildCalendarSegments,
  minutesFromPointer,
  resizeMinutes,
  snapMinutes,
} from "./calendar";
import { makeEntry } from "./test-fixtures";

describe("calendar math", () => {
  it("snaps pointer offsets to fifteen-minute steps", () => {
    expect(snapMinutes(-20)).toBe(0);
    expect(snapMinutes(7)).toBe(0);
    expect(snapMinutes(8)).toBe(15);
    expect(snapMinutes(1441)).toBe(MINUTES_PER_DAY);
    expect(minutesFromPointer(0, 1440)).toBe(0);
    expect(minutesFromPointer(90, 1440)).toBe(90);
    expect(minutesFromPointer(100, 1440)).toBe(105);
    expect(minutesFromPointer(2000, 1440)).toBe(1440);
    expect(minutesFromPointer(10, 0)).toBe(0);
  });

  it("resizes an edge while keeping a non-empty interval", () => {
    expect(resizeMinutes(60, 120, "end", 15)).toEqual({ startMinutes: 60, endMinutes: 135 });
    expect(resizeMinutes(60, 120, "start", -15)).toEqual({ startMinutes: 45, endMinutes: 120 });
    expect(resizeMinutes(60, 75, "end", -15)).toBeNull();
    expect(resizeMinutes(60, 75, "start", 15)).toBeNull();
  });

  it("splits entries at local midnight and flags the first and last segments", () => {
    const entries = [
      makeEntry({
        id: "overnight",
        startedAt: "2026-01-05T23:00:00.000Z",
        endedAt: "2026-01-06T01:00:00.000Z",
        durationSeconds: "7200",
      }),
      makeEntry({
        id: "outside",
        startedAt: "2026-01-12T09:00:00.000Z",
        endedAt: "2026-01-12T10:00:00.000Z",
      }),
    ];
    const segments = buildCalendarSegments(
      entries,
      ["2026-01-05", "2026-01-06", "2026-01-07"],
      "UTC",
      "2026-01-07T00:00:00.000Z",
    );
    expect(segments).toHaveLength(2);
    expect(segments[0]).toMatchObject({
      key: "overnight:2026-01-05",
      date: "2026-01-05",
      startMinutes: 23 * 60,
      endMinutes: 1440,
      isStart: true,
      isEnd: false,
    });
    expect(segments[1]).toMatchObject({
      key: "overnight:2026-01-06",
      date: "2026-01-06",
      startMinutes: 0,
      endMinutes: 60,
      isStart: false,
      isEnd: true,
    });
  });

  it("positions a running entry up to now", () => {
    const entries = [
      makeEntry({
        id: "running",
        startedAt: "2026-01-05T09:00:00.000Z",
        endedAt: null,
        durationSeconds: "0",
      }),
    ];
    const segments = buildCalendarSegments(
      entries,
      ["2026-01-05"],
      "UTC",
      "2026-01-05T10:30:00.000Z",
    );
    expect(segments).toHaveLength(1);
    expect(segments[0]?.endMinutes).toBe(10 * 60 + 30);
  });

  it("orders segments by date and start time", () => {
    const entries = [
      makeEntry({
        id: "late",
        startedAt: "2026-01-05T14:00:00.000Z",
        endedAt: "2026-01-05T15:00:00.000Z",
      }),
      makeEntry({
        id: "early",
        startedAt: "2026-01-05T08:00:00.000Z",
        endedAt: "2026-01-05T09:00:00.000Z",
      }),
    ];
    const segments = buildCalendarSegments(
      entries,
      ["2026-01-05"],
      "UTC",
      "2026-01-06T00:00:00.000Z",
    );
    expect(segments.map((segment) => segment.entry.id)).toEqual(["early", "late"]);
  });
});
