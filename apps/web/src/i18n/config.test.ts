import { describe, expect, it } from "vitest";

import {
  defaultLocale,
  isLocale,
  localeCookieName,
  locales,
  preferenceCookieMaxAge,
  timeZoneCookieName,
} from "./config";

describe("locales", () => {
  it("ships English as the source locale with Italian, French, German and Dutch translations", () => {
    expect(locales).toEqual(["en", "it", "fr", "de", "nl"]);
    expect(defaultLocale).toBe("en");
  });

  it("accepts only supported locale codes", () => {
    for (const locale of locales) expect(isLocale(locale)).toBe(true);
    expect(isLocale("es")).toBe(false);
    expect(isLocale("EN")).toBe(false);
    expect(isLocale(undefined)).toBe(false);
  });

  it("uses stable cookie names and a one-year lifetime", () => {
    expect(localeCookieName).toBe("FAIRHOUR_LOCALE");
    expect(timeZoneCookieName).toBe("FAIRHOUR_TIME_ZONE");
    expect(preferenceCookieMaxAge).toBe(31_536_000);
  });
});
