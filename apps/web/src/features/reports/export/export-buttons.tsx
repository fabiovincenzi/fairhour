"use client";

import { Button } from "@fairhour/ui";
import { useLocale, useTranslations } from "next-intl";

import type { ReportFilters } from "../filters";
import { reportExportFileName, reportExportHref, type ReportExportFormat } from "./export-request";

export interface ReportExportButtonsProps {
  readonly filters: ReportFilters;
}

/** Start the browser download for one report format using the current filters. */
export function downloadReportExport(
  format: ReportExportFormat,
  filters: ReportFilters,
  locale: string,
): void {
  const anchor = document.createElement("a");
  anchor.href = reportExportHref(format, filters, locale);
  anchor.download = reportExportFileName(format, filters);
  anchor.rel = "noopener";
  document.body.append(anchor);
  anchor.click();
  anchor.remove();
}

/** PDF timesheet and CSV download buttons for the current report filters. */
export function ReportExportButtons({ filters }: ReportExportButtonsProps) {
  const t = useTranslations("reports.export");
  const locale = useLocale();
  const invalidRange = filters.from > filters.to;

  function download(format: ReportExportFormat): void {
    if (invalidRange) return;
    downloadReportExport(format, filters, locale);
  }

  return (
    <div role="group" aria-label={t("label")} className="flex flex-wrap gap-2">
      <Button
        type="button"
        size="sm"
        variant="outline"
        disabled={invalidRange}
        data-testid="export-pdf"
        onClick={() => {
          download("pdf");
        }}
      >
        {t("pdf")}
      </Button>
      <Button
        type="button"
        size="sm"
        variant="outline"
        disabled={invalidRange}
        data-testid="export-csv"
        onClick={() => {
          download("csv");
        }}
      >
        {t("csv")}
      </Button>
    </div>
  );
}
