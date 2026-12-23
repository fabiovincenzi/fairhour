import { describe, expect, it } from "vitest";

import {
  elapsedSeconds,
  newOptimisticEntryId,
  optimisticTimerEntry,
  stripTimerTitle,
  timerTitle,
} from "./timer-state";

describe("elapsedSeconds", () => {
  it("counts whole seconds from the start instant", () => {
    expect(elapsedSeconds("2026-01-01T10:00:00.000Z", Date.parse("2026-01-01T10:01:05.900Z"))).toBe(
      65n,
    );
  });

  it("clamps negative or invalid instants to zero", () => {
    expect(elapsedSeconds("2026-01-01T10:00:00.000Z", Date.parse("2026-01-01T09:59:00.000Z"))).toBe(
      0n,
    );
    expect(elapsedSeconds("not-a-date", Date.parse("2026-01-01T10:00:00.000Z"))).toBe(0n);
  });
});

describe("timer title", () => {
  it("adds the clock before the page title and removes it again", () => {
    expect(timerTitle(65n, "Projects")).toBe("0:01:05 · Projects");
    expect(stripTimerTitle("0:01:05 · Projects")).toBe("Projects");
  });

  it("keeps a title that has no timer prefix", () => {
    expect(stripTimerTitle("Projects")).toBe("Projects");
    expect(timerTitle(5n, "  Dashboard  ")).toBe("0:00:05 · Dashboard");
    expect(timerTitle(5n, "  ")).toBe("0:00:05");
    expect(stripTimerTitle("0:00:05")).toBe("");
  });
});

describe("optimisticTimerEntry", () => {
  it("builds a running entry from the start input with defaults", () => {
    const entry = optimisticTimerEntry(
      { description: "Write tests", projectId: "project-1" },
      "2026-01-01T10:00:00.000Z",
      "optimistic-1",
    );

    expect(entry).toMatchObject({
      id: "optimistic-1",
      projectId: "project-1",
      taskId: null,
      description: "Write tests",
      startedAt: "2026-01-01T10:00:00.000Z",
      endedAt: null,
      durationSeconds: "0",
      billable: true,
      source: "web",
      tagIds: [],
    });
  });

  it("honours an injected start instant and source", () => {
    const entry = optimisticTimerEntry(
      { startedAt: "2026-01-01T09:00:00.000Z", source: "desktop" },
      "2026-01-01T10:00:00.000Z",
      "optimistic-2",
    );

    expect(entry.startedAt).toBe("2026-01-01T09:00:00.000Z");
    expect(entry.source).toBe("desktop");
  });

  it("generates distinct ids", () => {
    expect(newOptimisticEntryId()).not.toBe(newOptimisticEntryId());
  });
});
