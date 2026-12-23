import { describe, expect, it } from "vitest";
import { parseDemoMode } from "./mode.ts";

describe("parseDemoMode", () => {
  it("defaults to false when unset or empty", () => {
    expect(parseDemoMode({})).toBe(false);
    expect(parseDemoMode({ DEMO_MODE: "" })).toBe(false);
    expect(parseDemoMode({ DEMO_MODE: "   " })).toBe(false);
  });

  it("reads true and false case-insensitively", () => {
    expect(parseDemoMode({ DEMO_MODE: "true" })).toBe(true);
    expect(parseDemoMode({ DEMO_MODE: " TRUE " })).toBe(true);
    expect(parseDemoMode({ DEMO_MODE: "false" })).toBe(false);
    expect(parseDemoMode({ DEMO_MODE: "False" })).toBe(false);
  });

  it("rejects any other value", () => {
    expect(() => parseDemoMode({ DEMO_MODE: "yes" })).toThrow(
      "DEMO_MODE must be 'true' or 'false'",
    );
    expect(() => parseDemoMode({ DEMO_MODE: "1" })).toThrow(/DEMO_MODE/);
  });
});
