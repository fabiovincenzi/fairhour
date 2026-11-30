import { describe, expect, it } from "vitest";

import { previewQuickAdd, resolveTimeZone } from "./preview";

const inputs = {
  now: "2026-05-01T09:00:00Z",
  timeZone: "Europe/Rome",
  locale: "en" as const,
};

describe("previewQuickAdd", () => {
  it("uses the shared core parser for a duration and description", () => {
    const draft = previewQuickAdd("2h30m writing the proposal", inputs);

    expect(draft.durationSeconds).toBe(9000n);
    expect(draft.description).toBe("writing the proposal");
    expect(draft.confidence).toBe("high");
  });

  it("keeps warnings and errors from the parser", () => {
    const warning = previewQuickAdd("3-4 meeting", inputs);
    expect(warning.confidence).toBe("medium");
    expect(warning.issues.map((issue) => issue.code)).toContain("assumed-time-range");

    const error = previewQuickAdd("banana", inputs);
    expect(error.confidence).toBe("low");
    expect(error.issues.map((issue) => issue.code)).toContain("missing-duration");
  });

  it("understands the Italian locale", () => {
    const draft = previewQuickAdd("2 ore scrittura", { ...inputs, locale: "it" });

    expect(draft.durationSeconds).toBe(7200n);
    expect(draft.description).toBe("scrittura");
  });
});

describe("resolveTimeZone", () => {
  it("keeps a resolved IANA zone and falls back to UTC", () => {
    expect(resolveTimeZone("Europe/Rome")).toBe("Europe/Rome");
    expect(resolveTimeZone(undefined)).toBe("UTC");
    expect(resolveTimeZone("   ")).toBe("UTC");
  });
});
