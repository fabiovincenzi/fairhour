import { describe, expect, it } from "vitest";

import type { TrayMessages } from "./messages";
import { trayMessages } from "./messages";

describe("trayMessages", () => {
  it("has the same keys in every locale and no empty strings", () => {
    const english = Object.keys(trayMessages.en).sort();
    expect(Object.keys(trayMessages.it).sort()).toEqual(english);

    for (const locale of ["en", "it"] as const) {
      const keys = Object.keys(trayMessages[locale]) as (keyof TrayMessages)[];
      for (const key of keys) {
        expect(trayMessages[locale][key].trim(), `${locale}.${key}`).not.toBe("");
      }
    }
  });
});
