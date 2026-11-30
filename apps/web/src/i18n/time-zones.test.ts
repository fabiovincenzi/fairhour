import { describe, expect, it } from "vitest";

import { fallbackTimeZone, isValidTimeZone, listTimeZones } from "./time-zones";

describe("time zones", () => {
  it("lists a sorted, duplicate-free set that includes UTC", () => {
    const zones = listTimeZones();
    expect(zones).toContain(fallbackTimeZone);
    expect(new Set(zones).size).toBe(zones.length);
    expect([...zones]).toEqual([...zones].sort((a, b) => a.localeCompare(b, "en")));
  });

  it("falls back to UTC when the runtime has no Intl.supportedValuesOf", () => {
    const original = Intl.supportedValuesOf;
    Object.defineProperty(Intl, "supportedValuesOf", {
      value: undefined,
      configurable: true,
      writable: true,
    });
    try {
      expect(listTimeZones()).toEqual([fallbackTimeZone]);
    } finally {
      Object.defineProperty(Intl, "supportedValuesOf", {
        value: original,
        configurable: true,
        writable: true,
      });
    }
  });

  it("accepts IANA time zones and rejects everything else", () => {
    expect(isValidTimeZone("UTC")).toBe(true);
    expect(isValidTimeZone("Europe/Rome")).toBe(true);
    expect(isValidTimeZone("America/New_York")).toBe(true);
    expect(isValidTimeZone("Not/AZone")).toBe(false);
    expect(isValidTimeZone("")).toBe(false);
  });
});
