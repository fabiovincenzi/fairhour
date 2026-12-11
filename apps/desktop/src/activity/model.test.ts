import { describe, expect, it } from "vitest";

import {
  activitySampleSchema,
  categorizeApp,
  frontmostAppSchema,
  isSuggestableCategory,
  sameApp,
} from "./model";

describe("categorizeApp", () => {
  it.each([
    ["Visual Studio Code", "ide"],
    ["IntelliJ IDEA", "ide"],
    ["Xcode", "ide"],
    ["Zed", "ide"],
    ["Figma", "design"],
    ["Adobe Photoshop 2026", "design"],
    ["Blender", "design"],
    ["Adobe Premiere Pro", "video"],
    ["DaVinci Resolve", "video"],
    ["OBS Studio", "video"],
    ["Slack", "other"],
    ["Google Chrome", "other"],
  ])("classifies %s as %s", (name, category) => {
    expect(categorizeApp({ name })).toBe(category);
  });

  it("matches the identifier when the app name is generic", () => {
    expect(categorizeApp({ name: "Electron", identifier: "com.microsoft.VSCode" })).toBe("ide");
    expect(categorizeApp({ name: "Electron", identifier: "com.figma.Desktop" })).toBe("design");
  });

  it("is case-insensitive", () => {
    expect(categorizeApp({ name: "FIGMA" })).toBe("design");
  });
});

describe("isSuggestableCategory", () => {
  it("keeps work categories and drops other apps", () => {
    expect(isSuggestableCategory("ide")).toBe(true);
    expect(isSuggestableCategory("design")).toBe(true);
    expect(isSuggestableCategory("video")).toBe(true);
    expect(isSuggestableCategory("other")).toBe(false);
  });
});

describe("sameApp", () => {
  it("compares the name and identifier ignoring case and surrounding spaces", () => {
    expect(
      sameApp(
        { name: " Code ", identifier: "COM.MICROSOFT.VSCODE" },
        { name: "code", identifier: "com.microsoft.vscode" },
      ),
    ).toBe(true);
    expect(sameApp({ name: "Code" }, { name: "Code", identifier: "com.microsoft.vscode" })).toBe(
      false,
    );
    expect(sameApp({ name: "Figma" }, { name: "Sketch" })).toBe(false);
  });
});

describe("schemas", () => {
  it("accepts a frontmost app with an optional identifier", () => {
    expect(frontmostAppSchema.parse({ name: "  Figma  " })).toEqual({ name: "Figma" });
    expect(
      frontmostAppSchema.parse({ name: "Code", identifier: "  com.microsoft.vscode  " }),
    ).toEqual({ name: "Code", identifier: "com.microsoft.vscode" });
  });

  it("rejects an empty name and unknown keys", () => {
    expect(frontmostAppSchema.safeParse({ name: "   " }).success).toBe(false);
    expect(frontmostAppSchema.safeParse({ name: "Code", title: "secret" }).success).toBe(false);
  });

  it("validates activity samples with ISO timestamps", () => {
    const sample = {
      app: { name: "Figma" },
      category: "design",
      startedAt: "2026-05-01T09:00:00Z",
      endedAt: "2026-05-01T09:30:00Z",
    };
    expect(activitySampleSchema.parse(sample)).toEqual(sample);
    expect(activitySampleSchema.safeParse({ ...sample, category: "browsing" }).success).toBe(false);
    expect(activitySampleSchema.safeParse({ ...sample, startedAt: "yesterday" }).success).toBe(
      false,
    );
  });
});
