import { z } from "zod";

import {
  filtersToSearchParams,
  parseReportFilters,
  type ReportFilters,
  type SearchParamsReader,
} from "../filters";

/** The API route that renders report downloads. */
export const REPORT_EXPORT_PATH = "/api/reports/export";

export const reportExportFormats = ["pdf", "csv"] as const;

export const reportExportFormatSchema = z.enum(reportExportFormats);

export type ReportExportFormat = z.infer<typeof reportExportFormatSchema>;

const localeSchema = z.string().refine(
  (locale) => {
    try {
      new Intl.DateTimeFormat(locale);
      return true;
    } catch {
      return false;
    }
  },
  { error: "Expected a BCP 47 locale tag" },
);

/** A parsed download request: the file format, the active report filters and the display locale. */
export interface ReportExportRequest {
  readonly format: ReportExportFormat;
  readonly filters: ReportFilters;
  readonly locale: string | null;
}

/** Parse the URL search params of an export download, sharing the report filter grammar. */
export function parseReportExportRequest(
  params: SearchParamsReader,
  today: string,
): ReportExportRequest {
  const format = reportExportFormatSchema.parse(params.get("format") ?? "");
  const rawLocale = params.get("locale");
  const locale = rawLocale === null || rawLocale === "" ? null : localeSchema.parse(rawLocale);
  return { format, filters: parseReportFilters(params, today), locale };
}

/** The download URL for the current report filters in the requested format. */
export function reportExportHref(
  format: ReportExportFormat,
  filters: ReportFilters,
  locale?: string,
): string {
  const params = filtersToSearchParams(filters);
  params.set("format", format);
  if (locale !== undefined && locale !== "") params.set("locale", locale);
  const query = params.toString();
  return query === "" ? REPORT_EXPORT_PATH : `${REPORT_EXPORT_PATH}?${query}`;
}

function fileNamePart(value: string): string {
  return value.replaceAll(/[^A-Za-z0-9-]/g, "-");
}

/** The downloaded file name: dates keep downloads from overwriting each other. */
export function reportExportFileName(format: ReportExportFormat, filters: ReportFilters): string {
  const range = `${fileNamePart(filters.from)}-${fileNamePart(filters.to)}`;
  return format === "pdf" ? `timesheet-${range}.pdf` : `report-${range}.csv`;
}
