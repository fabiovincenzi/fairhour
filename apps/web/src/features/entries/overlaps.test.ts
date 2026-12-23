import { describe, expect, it } from "vitest";

import { computeOverlaps, largestOverlap } from "./overlaps";
import { makeEntry } from "./test-fixtures";

describe("computeOverlaps", () => {
  it("returns nothing for fewer than two entries or non-overlapping intervals", () => {
    const entry = makeEntry();
    expect(computeOverlaps([entry], "2026-01-05T12:00:00.000Z").ids.size).toBe(0);
    const touching = makeEntry({
      id: "second",
      startedAt: "2026-01-05T10:00:00.000Z",
      endedAt: "2026-01-05T11:00:00.000Z",
    });
    const summary = computeOverlaps([entry, touching], "2026-01-05T12:00:00.000Z");
    expect(summary.pairs).toEqual([]);
    expect(summary.ids.size).toBe(0);
  });

  it("marks both entries of an overlapping pair with its shared seconds", () => {
    const first = makeEntry({
      id: "a",
      startedAt: "2026-01-05T09:00:00.000Z",
      endedAt: "2026-01-05T11:00:00.000Z",
    });
    const second = makeEntry({
      id: "b",
      startedAt: "2026-01-05T10:00:00.000Z",
      endedAt: "2026-01-05T12:00:00.000Z",
    });
    const summary = computeOverlaps([first, second], "2026-01-05T13:00:00.000Z");
    expect(summary.pairs).toEqual([{ firstId: "a", secondId: "b", overlapSeconds: 3600n }]);
    expect([...summary.ids].sort()).toEqual(["a", "b"]);
    expect(largestOverlap(summary.byEntry.get("a"))).toBe(3600n);
    expect(largestOverlap(summary.byEntry.get("b"))).toBe(3600n);
    expect(summary.byEntry.get("a")?.[0]?.otherId).toBe("b");
  });

  it("measures a running entry up to now", () => {
    const running = makeEntry({
      id: "run",
      startedAt: "2026-01-05T09:00:00.000Z",
      endedAt: null,
    });
    const other = makeEntry({
      id: "other",
      startedAt: "2026-01-05T10:30:00.000Z",
      endedAt: "2026-01-05T11:30:00.000Z",
    });
    const overlapping = computeOverlaps([running, other], "2026-01-05T11:00:00.000Z");
    expect(overlapping.pairs[0]?.secondId).toBe("other");
    expect(overlapping.pairs[0]?.overlapSeconds).toBe(1800n);
    expect(largestOverlap([])).toBeNull();
    expect(largestOverlap(undefined)).toBeNull();
  });
});
