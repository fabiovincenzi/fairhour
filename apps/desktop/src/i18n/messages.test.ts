import { describe, expect, it } from "vitest";

import { messages, resolveLocale } from "./messages";

describe("resolveLocale", () => {
  it("uses Italian for Italian language tags, in any case", () => {
    expect(resolveLocale("it")).toBe("it");
    expect(resolveLocale("it-IT")).toBe("it");
    expect(resolveLocale("IT-ch")).toBe("it");
  });

  it("falls back to English for other and missing languages", () => {
    expect(resolveLocale("en-US")).toBe("en");
    expect(resolveLocale("fr")).toBe("en");
    expect(resolveLocale(undefined)).toBe("en");
    expect(resolveLocale("")).toBe("en");
  });
});

describe("messages", () => {
  it("has the same keys in every locale and no empty strings", () => {
    const english = Object.keys(messages.en).sort();
    expect(Object.keys(messages.it).sort()).toEqual(english);
    for (const locale of ["en", "it"] as const) {
      const keys = Object.keys(messages[locale]) as (keyof typeof messages.en)[];
      for (const key of keys) {
        expect(messages[locale][key].trim()).not.toBe("");
      }
    }
  });
});
