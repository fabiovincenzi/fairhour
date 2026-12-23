import { entriesToCsv, type EntryCsvRow } from "@fairhour/core";
import { sum, type CurrencyCode, type Money } from "@fairhour/money";
import type { Timesheet, TimesheetEntry } from "@fairhour/pdf";

import type { ReportFilters } from "../filters";

/** One time entry as the report export sees it, with its resolved billable amount. */
export interface ReportExportEntry {
  readonly id: string;
  readonly projectId: string | null;
  readonly taskId: string | null;
  readonly description: string;
  readonly start: string;
  readonly end: string | null;
  readonly durationSeconds: bigint;
  readonly billable: boolean;
  readonly tagNames: readonly string[];
  readonly amount: Money;
}

/** Everything the PDF timesheet and CSV download need, already loaded and priced. */
export interface ReportExportData {
  readonly workspace: { readonly name: string };
  readonly client: { readonly name: string; readonly contact?: string | undefined };
  readonly filters: ReportFilters;
  readonly locale: string;
  readonly timeZone: string;
  readonly currency: CurrencyCode;
  readonly entries: readonly ReportExportEntry[];
}

function secondsAsNumber(seconds: bigint): number {
  const value = Number(seconds);
  if (!Number.isSafeInteger(value)) throw new RangeError("Duration is too large for a document");
  return value;
}

/** The CSV rows of the filtered entries, using the documented `entriesToCsv` columns. */
export function reportCsvRows(entries: readonly ReportExportEntry[]): readonly EntryCsvRow[] {
  return entries.map((entry) => ({
    id: entry.id,
    projectId: entry.projectId ?? "",
    ...(entry.taskId === null ? {} : { taskId: entry.taskId }),
    description: entry.description,
    billable: entry.billable,
    tags: [...entry.tagNames],
    start: entry.start,
    end: entry.end,
  }));
}

/** Serialise the filtered entries as RFC 4180 CSV (formula cells are escaped by `@fairhour/core`). */
export function buildReportCsv(data: Pick<ReportExportData, "entries">): string {
  return entriesToCsv(reportCsvRows(data.entries));
}

/** Build the `@fairhour/pdf` timesheet from the filtered entries and their exact totals. */
export function buildReportTimesheet(data: ReportExportData): Timesheet {
  const entries: TimesheetEntry[] = data.entries.map((entry) => ({
    start: entry.start,
    end: entry.end,
    description: entry.description,
    durationSeconds: secondsAsNumber(entry.durationSeconds),
    amount: entry.amount,
  }));
  const durationSeconds = data.entries.reduce(
    (total, entry) => total + secondsAsNumber(entry.durationSeconds),
    0,
  );
  const amount = sum(
    data.entries.map((entry) => entry.amount),
    data.currency,
  );
  return {
    workspace: { name: data.workspace.name },
    client: {
      name: data.client.name,
      ...(data.client.contact === undefined ? {} : { contact: data.client.contact }),
    },
    period: { from: data.filters.from, to: data.filters.to },
    locale: data.locale,
    timeZone: data.timeZone,
    entries,
    totals: { durationSeconds, amount },
  };
}
