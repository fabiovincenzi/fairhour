import { formatMoney } from "@fairhour/money";
import type { Money } from "@fairhour/money";

import { labelsForLocale } from "./labels";
import type { TimesheetPeriod } from "./types";

const DATE_OPTIONS: Intl.DateTimeFormatOptions = {
  year: "numeric",
  month: "short",
  day: "2-digit",
};

/** The date of an instant as seen in `timeZone`, in the document language. */
export function formatEntryDate(instant: string, locale: string, timeZone: string): string {
  return new Intl.DateTimeFormat(locale, { ...DATE_OPTIONS, timeZone }).format(new Date(instant));
}

/** A `YYYY-MM-DD` local date, in the document language (never shifted by the host time zone). */
export function formatLocalDate(localDate: string, locale: string): string {
  const instant = `${localDate}T00:00:00Z`;
  return new Intl.DateTimeFormat(locale, { ...DATE_OPTIONS, timeZone: "UTC" }).format(
    new Date(instant),
  );
}

/** Both ends of the period, locale-aware, joined with an en dash. */
export function formatPeriod(period: TimesheetPeriod, locale: string): string {
  return `${formatLocalDate(period.from, locale)} – ${formatLocalDate(period.to, locale)}`;
}

/** An amount in the locale's grouping and currency style, exactly as `@fairhour/money` does. */
export function formatAmount(amount: Money, locale: string): string {
  return formatMoney(amount, locale);
}

/**
 * Whole seconds as hours and minutes (or seconds below a minute), using the locale's short
 * labels. The arithmetic stays on `bigint`, so no floating point touches a duration.
 */
export function formatDuration(seconds: number, locale: string): string {
  const labels = labelsForLocale(locale);
  const total = BigInt(seconds);
  const hours = total / 3600n;
  const minutes = (total % 3600n) / 60n;
  const remainder = total % 60n;
  if (total === 0n) return `0 ${labels.minuteShort}`;
  if (hours === 0n) {
    return minutes === 0n
      ? `${remainder.toString()} ${labels.secondShort}`
      : `${minutes.toString()} ${labels.minuteShort}`;
  }
  if (minutes === 0n) return `${hours.toString()} ${labels.hourShort}`;
  return `${hours.toString()} ${labels.hourShort} ${minutes.toString()} ${labels.minuteShort}`;
}
