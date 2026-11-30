"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";

import {
  isLocale,
  localeCookieName,
  preferenceCookieMaxAge,
  timeZoneCookieName,
} from "@/i18n/config";
import { isValidTimeZone } from "@/i18n/time-zones";

function preferenceCookie() {
  return {
    path: "/",
    maxAge: preferenceCookieMaxAge,
    sameSite: "lax" as const,
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
  };
}

/** Persists the interface locale; the next render reads it from `request.ts`. */
export async function setLocale(locale: string): Promise<void> {
  if (!isLocale(locale)) return;
  const cookieStore = await cookies();
  cookieStore.set(localeCookieName, locale, preferenceCookie());
  revalidatePath("/", "layout");
}

/** Persists the display time zone used by `next-intl` formatters. */
export async function setTimeZone(timeZone: string): Promise<void> {
  if (!isValidTimeZone(timeZone)) return;
  const cookieStore = await cookies();
  cookieStore.set(timeZoneCookieName, timeZone, preferenceCookie());
  revalidatePath("/", "layout");
}
