import { describe, expect, it } from "vitest";

import { activityMessages } from "./messages";

describe("activityMessages", () => {
  it("has the same keys in every locale and no empty strings", () => {
    const english = Object.keys(activityMessages.en).sort();
    expect(Object.keys(activityMessages.it).sort()).toEqual(english);

    for (const locale of ["en", "it"] as const) {
      const keys = Object.keys(activityMessages[locale]) as (keyof typeof activityMessages.en)[];
      for (const key of keys) {
        expect(activityMessages[locale][key].trim(), `${locale}.${key}`).not.toBe("");
      }
    }
  });

  it("explains that suggestions are off by default and stored locally", () => {
    expect(activityMessages.en.toggleDescription).toContain("Off by default");
    expect(activityMessages.en.privacyNotice).toContain("local storage");
    expect(activityMessages.en.privacyNotice).toContain("one click");
  });
});
