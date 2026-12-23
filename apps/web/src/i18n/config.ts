/** Locales the app ships with. English is the source; add a line here for a new translation. */
export const locales = ["en", "it", "es", "fr", "de", "nl", "pt-BR"] as const;

export type Locale = (typeof locales)[number];

export const defaultLocale: Locale = "en";

/** Cookie that remembers the visible locale. Read on the server in `request.ts`. */
export const localeCookieName = "FAIRHOUR_LOCALE";

/** Cookie that remembers the display time zone. */
export const timeZoneCookieName = "FAIRHOUR_TIME_ZONE";

/** Locale and time-zone preferences live for a year. */
export const preferenceCookieMaxAge = 60 * 60 * 24 * 365;

export function isLocale(value: string | undefined): value is Locale {
  return value !== undefined && (locales as readonly string[]).includes(value);
}
