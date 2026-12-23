"use client";

import { EmptyState } from "@fairhour/ui";
import { useQuery } from "@tanstack/react-query";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useLocale, useTimeZone, useTranslations } from "next-intl";
import { useEffect, useMemo, useState } from "react";

import { localDateOfInstant } from "../entries/time";
import {
  filtersToSearchParams,
  parseReportFilters,
  reportQueryInput,
  type ReportFilters,
} from "./filters";
import { ReportCharts } from "./charts/report-charts";
import { ReportExportButtons } from "./export/export-buttons";
import { ReportFiltersPanel } from "./report-filters";
import { ReportSummary } from "./report-summary";
import { ReportTable } from "./report-table";
import { summarizeReport } from "./totals";
import { CardListSkeleton } from "@/components/loading-skeletons";
import { useTRPC } from "../../lib/trpc/client";
import { TrpcErrorToasts } from "../../lib/trpc/error-toast";

/** The reports dashboard: URL-backed period and dimension filters with SQL-grouped totals. */
export function ReportsScreen() {
  const t = useTranslations("reports");
  const locale = useLocale();
  const timeZone = useTimeZone() ?? "UTC";
  const trpc = useTRPC();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const today = localDateOfInstant(new Date().toISOString(), timeZone);

  const [filters, setFilters] = useState<ReportFilters>(() =>
    parseReportFilters(searchParams, today),
  );

  useEffect(() => {
    setFilters(parseReportFilters(searchParams, today));
  }, [searchParams, today]);

  function applyFilters(next: ReportFilters): void {
    setFilters(next);
    const query = filtersToSearchParams(next).toString();
    router.replace(query === "" ? pathname : `${pathname}?${query}`);
  }

  const rangeValid = filters.from <= filters.to;
  const reportQuery = useQuery(
    trpc.reports.query.queryOptions(reportQueryInput(filters), { enabled: rangeValid }),
  );
  const clientsQuery = useQuery(
    trpc.clients.list.queryOptions({ limit: 200, includeArchived: true }),
  );
  const projectsQuery = useQuery(
    trpc.projects.list.queryOptions({ limit: 200, includeArchived: true }),
  );
  const tasksQuery = useQuery(trpc.tasks.list.queryOptions({ limit: 200, includeArchived: true }));
  const tagsQuery = useQuery(trpc.tags.list.queryOptions({ limit: 200, includeArchived: true }));

  const groups = useMemo(() => reportQuery.data ?? [], [reportQuery.data]);
  const totals = useMemo(() => summarizeReport(groups), [groups]);

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight">{t("title")}</h1>
          <p className="text-sm text-muted-foreground">{t("description")}</p>
        </div>
        <ReportExportButtons filters={filters} />
      </header>

      <ReportFiltersPanel
        filters={filters}
        clients={clientsQuery.data?.items ?? []}
        projects={projectsQuery.data?.items ?? []}
        tasks={tasksQuery.data?.items ?? []}
        tags={tagsQuery.data?.items ?? []}
        today={today}
        onChange={applyFilters}
      />

      {!rangeValid ? null : reportQuery.isLoading ? (
        <CardListSkeleton label={t("loading")} rows={3} />
      ) : groups.length === 0 ? (
        <EmptyState title={t("empty")} description={t("emptyDescription")} />
      ) : (
        <>
          <ReportSummary totals={totals} locale={locale} />
          <ReportCharts
            filters={filters}
            groups={groups}
            projects={projectsQuery.data?.items ?? []}
            locale={locale}
          />
          <ReportTable groups={groups} groupBy={filters.groupBy} locale={locale} />
        </>
      )}

      <TrpcErrorToasts
        errors={[
          reportQuery.error,
          clientsQuery.error,
          projectsQuery.error,
          tasksQuery.error,
          tagsQuery.error,
        ]}
      />
    </div>
  );
}
