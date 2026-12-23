import { minorUnitExponent, moneyFromJson } from "@fairhour/money";

import type { ReportGroupBy } from "../filters";

/** Chart height in pixels; also the initial dimension used before the container is measured. */
export const CHART_HEIGHT = 288;

/** Seconds as decimal hours for a chart coordinate only; displayed values stay exact. */
export function secondsToChartHours(seconds: string): number {
  const value = Number(seconds);
  return Number.isFinite(value) ? value / 3600 : 0;
}

/** A money DTO as a major-unit number for a chart coordinate only; labels stay exact. */
export function moneyDtoToChartNumber(amount: {
  readonly amount: string;
  readonly currency: string;
}): number {
  const value = moneyFromJson(amount);
  const factor = 10 ** minorUnitExponent(value.currency);
  return Number(value.amount) / factor;
}

/** A decimal ratio as a percentage number for a chart coordinate only. */
export function decimalToChartPercent(ratio: string): number {
  const value = Number(ratio) * 100;
  return Number.isFinite(value) ? value : 0;
}

/** Format a number for chart ticks and tooltips using the active locale. */
export function formatChartNumber(value: unknown, locale: string): string {
  if (typeof value !== "number" || !Number.isFinite(value)) return String(value);
  return new Intl.NumberFormat(locale, { maximumFractionDigits: 2 }).format(value);
}

/** Format a percentage value (0-100) for chart ticks and tooltips. */
export function formatChartPercent(value: unknown, locale: string): string {
  if (typeof value !== "number" || !Number.isFinite(value)) return String(value);
  return new Intl.NumberFormat(locale, {
    style: "percent",
    maximumFractionDigits: 1,
  }).format(value / 100);
}

/** The time dimension used for the hours-over-time chart: keep time groupings, else days. */
export function timeGroupByFor(groupBy: ReportGroupBy): "day" | "week" | "month" {
  return groupBy === "week" || groupBy === "month" ? groupBy : "day";
}
