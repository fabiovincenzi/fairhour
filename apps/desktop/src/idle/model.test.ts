import { describe, expect, it } from "vitest";

import {
  DEFAULT_IDLE_THRESHOLD_SECONDS,
  MAX_IDLE_THRESHOLD_SECONDS,
  MIN_IDLE_THRESHOLD_SECONDS,
  clampIdleStart,
  createDefaultIdleSettings,
  formatIdleDuration,
  idleDurationSeconds,
  idleSecondsSchema,
  idleSettingsSchema,
  idleStartFromSample,
} from "./model";

const NOW = "2026-05-01T09:13:00.000Z";

describe("idle settings", () => {
  it("defaults to twelve minutes", () => {
    expect(createDefaultIdleSettings()).toEqual({ thresholdSeconds: 720 });
    expect(DEFAULT_IDLE_THRESHOLD_SECONDS).toBe(720);
  });

  it("accepts whole minutes within the configurable range", () => {
    expect(
      idleSettingsSchema.safeParse({ thresholdSeconds: MIN_IDLE_THRESHOLD_SECONDS }).success,
    ).toBe(true);
    expect(
      idleSettingsSchema.safeParse({ thresholdSeconds: MAX_IDLE_THRESHOLD_SECONDS }).success,
    ).toBe(true);
  });

  it("rejects values outside the range, fractions and unknown keys", () => {
    for (const thresholdSeconds of [
      MIN_IDLE_THRESHOLD_SECONDS - 1,
      MAX_IDLE_THRESHOLD_SECONDS + 1,
      90.5,
    ]) {
      expect(idleSettingsSchema.safeParse({ thresholdSeconds }).success).toBe(false);
    }
    expect(idleSettingsSchema.safeParse({ thresholdSeconds: 720, extra: true }).success).toBe(
      false,
    );
  });

  it("validates the idle seconds the backend reports", () => {
    expect(idleSecondsSchema.parse(null)).toBeNull();
    expect(idleSecondsSchema.parse(0)).toBe(0);
    expect(idleSecondsSchema.safeParse(-1).success).toBe(false);
    expect(idleSecondsSchema.safeParse(1.5).success).toBe(false);
  });
});

describe("idleStartFromSample", () => {
  it("subtracts the idle seconds from the poll time", () => {
    expect(idleStartFromSample(NOW, 780)).toBe("2026-05-01T09:00:00.000Z");
  });

  it("floors fractional seconds", () => {
    expect(idleStartFromSample(NOW, 61.9)).toBe("2026-05-01T09:11:59.000Z");
  });

  it("returns null for invalid times or a negative idle period", () => {
    expect(idleStartFromSample("not a date", 60)).toBeNull();
    expect(idleStartFromSample(NOW, -1)).toBeNull();
    expect(idleStartFromSample(NOW, Number.NaN)).toBeNull();
  });
});

describe("clampIdleStart", () => {
  it("keeps the idle start when it falls after the entry began", () => {
    expect(clampIdleStart("2026-05-01T09:00:00.000Z", "2026-05-01T09:05:00.000Z")).toBe(
      "2026-05-01T09:05:00.000Z",
    );
  });

  it("uses the entry start when the idle period began earlier", () => {
    expect(clampIdleStart("2026-05-01T09:10:00.000Z", "2026-05-01T09:00:00.000Z")).toBe(
      "2026-05-01T09:10:00.000Z",
    );
  });

  it("falls back to the valid timestamp when the other is invalid", () => {
    expect(clampIdleStart("not a date", "2026-05-01T09:05:00.000Z")).toBe(
      "2026-05-01T09:05:00.000Z",
    );
    expect(clampIdleStart("2026-05-01T09:10:00.000Z", "not a date")).toBe(
      "2026-05-01T09:10:00.000Z",
    );
  });
});

describe("idleDurationSeconds", () => {
  it("counts whole seconds between two timestamps", () => {
    expect(idleDurationSeconds("2026-05-01T09:00:00.000Z", "2026-05-01T09:12:30.000Z")).toBe(750);
  });

  it("never returns a negative duration", () => {
    expect(idleDurationSeconds("2026-05-01T09:15:00.000Z", "2026-05-01T09:00:00.000Z")).toBe(0);
    expect(idleDurationSeconds("not a date", "2026-05-01T09:00:00.000Z")).toBe(0);
    expect(idleDurationSeconds("2026-05-01T09:00:00.000Z", "not a date")).toBe(0);
  });
});

describe("formatIdleDuration", () => {
  it("rounds to the nearest minute", () => {
    expect(formatIdleDuration(720)).toBe("12 min");
    expect(formatIdleDuration(750)).toBe("13 min");
    expect(formatIdleDuration(90)).toBe("2 min");
  });

  it("uses zero for invalid or negative input", () => {
    expect(formatIdleDuration(0)).toBe("0 min");
    expect(formatIdleDuration(-60)).toBe("0 min");
    expect(formatIdleDuration(Number.NaN)).toBe("0 min");
  });
});
