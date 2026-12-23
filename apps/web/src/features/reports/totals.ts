import { add, formatMoney, moneyFromJson, type Money } from "@fairhour/money";

import type { ReportGroupBy } from "./filters";
import type { ReportGroupDto } from "./types";

export interface ReportTotals {
  readonly seconds: bigint;
  readonly billableSeconds: bigint;
  /** Exact billable amounts summed per currency, sorted by currency code. */
  readonly amounts: readonly Money[];
}

/** Sum the SQL-aggregated report groups: exact seconds and exact amounts per currency. */
export function summarizeReport(groups: readonly ReportGroupDto[]): ReportTotals {
  let seconds = 0n;
  let billableSeconds = 0n;
  const amounts = new Map<string, Money>();
  for (const group of groups) {
    seconds += BigInt(group.seconds);
    billableSeconds += BigInt(group.billableSeconds);
    for (const amount of group.amounts) {
      const value = moneyFromJson(amount);
      const existing = amounts.get(value.currency);
      amounts.set(value.currency, existing === undefined ? value : add(existing, value));
    }
  }
  return {
    seconds,
    billableSeconds,
    amounts: [...amounts.entries()]
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([, value]) => value),
  };
}

function formatMonthKey(key: string, locale: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(key);
  if (match === null) return key;
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, 1));
  if (Number.isNaN(date.getTime())) return key;
  return new Intl.DateTimeFormat(locale, {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
}

function formatWeekKey(key: string): string {
  const match = /^(\d{4})-W(\d{2})$/.exec(key);
  return match === null ? key : `${match[1] ?? ""} W${match[2] ?? ""}`;
}

function formatDayKey(key: string, locale: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key);
  if (match === null) return key;
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 12));
  if (Number.isNaN(date.getTime())) return key;
  return new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" }).format(date);
}

/** Display label of a report group: formatted time keys, names, or the unassigned label. */
export function formatGroupLabel(
  group: Pick<ReportGroupDto, "key" | "label">,
  groupBy: ReportGroupBy,
  locale: string,
  unassignedLabel: string,
): string {
  if (group.key === "unassigned") return unassignedLabel;
  if (groupBy === "day") return formatDayKey(group.key, locale);
  if (groupBy === "week") return formatWeekKey(group.key);
  if (groupBy === "month") return formatMonthKey(group.key, locale);
  return group.label ?? group.key;
}

/** Format one amount DTO with `@fairhour/money`, never as a float. */
export function formatAmountDto(
  amount: { readonly amount: string; readonly currency: string },
  locale: string,
): string {
  return formatMoney(moneyFromJson(amount), locale);
}
