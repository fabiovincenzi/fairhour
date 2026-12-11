import { describe, expect, it } from "vitest";

import { MemoryStorage } from "../test/memory-storage";
import type { ActivitySample } from "./model";
import {
  ACTIVITY_STORAGE_KEY,
  MAX_ACTIVITY_SAMPLES,
  activityStateSchema,
  createEmptyActivityState,
  readActivityState,
  setActivityEnabled,
  withActivitySamples,
  wipeActivityData,
  writeActivityState,
} from "./store";

function sample(index: number): ActivitySample {
  const start = new Date(Date.UTC(2026, 4, 1, 9, 0, 0) + index * 60_000);
  const end = new Date(start.getTime() + 60_000);
  return {
    app: { name: "Figma" },
    category: "design",
    startedAt: start.toISOString(),
    endedAt: end.toISOString(),
  };
}

describe("readActivityState", () => {
  it("is off by default with no local history", () => {
    expect(readActivityState(new MemoryStorage())).toEqual({
      enabled: false,
      samples: [],
    });
  });

  it("round-trips a valid state", () => {
    const storage = new MemoryStorage();
    const state = { enabled: true, samples: [sample(0)] };

    writeActivityState(storage, state);

    expect(readActivityState(storage)).toEqual(state);
  });

  it("removes corrupt JSON and outdated shapes", () => {
    const storage = new MemoryStorage();
    storage.setItem(ACTIVITY_STORAGE_KEY, "{not json");
    expect(readActivityState(storage)).toEqual(createEmptyActivityState());
    expect(storage.getItem(ACTIVITY_STORAGE_KEY)).toBeNull();

    storage.setItem(ACTIVITY_STORAGE_KEY, JSON.stringify({ enabled: "yes", samples: [] }));
    expect(readActivityState(storage)).toEqual(createEmptyActivityState());
    expect(storage.getItem(ACTIVITY_STORAGE_KEY)).toBeNull();
  });
});

describe("setActivityEnabled", () => {
  it("turns collection on and keeps the existing history", () => {
    const storage = new MemoryStorage();
    writeActivityState(storage, { enabled: false, samples: [sample(0)] });

    const next = setActivityEnabled(storage, true);

    expect(next.enabled).toBe(true);
    expect(next.samples).toHaveLength(1);
    expect(readActivityState(storage)).toEqual(next);
  });

  it("turns collection off without deleting what is stored", () => {
    const storage = new MemoryStorage();
    writeActivityState(storage, { enabled: true, samples: [sample(0)] });

    expect(setActivityEnabled(storage, false)).toEqual({
      enabled: false,
      samples: [sample(0)],
    });
  });
});

describe("wipeActivityData", () => {
  it("removes every sample in one click and starts disabled", () => {
    const storage = new MemoryStorage();
    writeActivityState(storage, { enabled: true, samples: [sample(0), sample(1)] });

    expect(wipeActivityData(storage)).toEqual({ enabled: false, samples: [] });
    expect(storage.getItem(ACTIVITY_STORAGE_KEY)).toBeNull();
  });
});

describe("withActivitySamples", () => {
  it("keeps only the newest samples up to the limit", () => {
    const samples = Array.from({ length: MAX_ACTIVITY_SAMPLES + 3 }, (_, index) => sample(index));
    const next = withActivitySamples({ enabled: true, samples: [] }, samples);

    expect(next.samples).toHaveLength(MAX_ACTIVITY_SAMPLES);
    expect(next.samples[0]).toEqual(samples[3]);
    expect(next.samples.at(-1)).toEqual(samples.at(-1));
  });
});

describe("activityStateSchema", () => {
  it("rejects unknown keys and more samples than the limit", () => {
    expect(activityStateSchema.safeParse({ enabled: true, samples: [], extra: 1 }).success).toBe(
      false,
    );
    const samples = Array.from({ length: MAX_ACTIVITY_SAMPLES + 1 }, (_, index) => sample(index));
    expect(activityStateSchema.safeParse({ enabled: true, samples }).success).toBe(false);
  });
});
