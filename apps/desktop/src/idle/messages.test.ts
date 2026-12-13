import { describe, expect, it } from "vitest";

import { formatIdlePrompt, idleMessages } from "./messages";
import type { IdleMessages } from "./messages";

describe("idleMessages", () => {
  it("has the same keys in every locale and no empty strings", () => {
    const english = Object.keys(idleMessages.en).sort();
    expect(Object.keys(idleMessages.it).sort()).toEqual(english);

    for (const locale of ["en", "it"] as const) {
      const keys = Object.keys(idleMessages[locale]) as (keyof IdleMessages)[];
      for (const key of keys) {
        expect(idleMessages[locale][key].trim(), `${locale}.${key}`).not.toBe("");
      }
    }
  });

  it("asks about the idle period and offers both decisions", () => {
    expect(idleMessages.en.promptTemplate).toContain("{duration}");
    expect(idleMessages.en.keepAction).not.toBe("");
    expect(idleMessages.en.discardAction).not.toBe("");
  });
});

describe("formatIdlePrompt", () => {
  it("fills the duration placeholder", () => {
    expect(formatIdlePrompt(idleMessages.en.promptTemplate, "12 min")).toBe(
      "Idle for 12 min: keep or discard?",
    );
  });

  it("leaves a template without the placeholder untouched", () => {
    expect(formatIdlePrompt("Keep or discard?", "12 min")).toBe("Keep or discard?");
  });
});
