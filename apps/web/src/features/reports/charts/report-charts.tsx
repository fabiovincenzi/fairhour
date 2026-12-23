"use client";

import { useQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useId } from "react";

import { TrpcErrorToasts } from "../../../lib/trpc/error-toast";
import { useTRPC } from "../../../lib/trpc/client";
import type { ReportFilters } from "../filters";
import type { ReportGroupDto } from "../types";
import { BudgetBurnChart, type BudgetProjectName } from "./budget-burn-chart";
import { timeGroupByFor } from "./chart-data";
import { EffectiveRateChart } from "./effective-rate-chart";
import { HoursOverTimeChart } from "./hours-over-time-chart";
import { RevenueByClientChart } from "./revenue-by-client-chart";

export interface ReportChartsProps {
  readonly filters: ReportFilters;
  readonly groups: readonly ReportGroupDto[];
  readonly projects: readonly BudgetProjectName[];
  readonly locale: string;
}

function chartFilterInput(filters: ReportFilters) {
  return {
    from: filters.from,
    to: filters.to,
    ...(filters.clientId === null ? {} : { clientId: filters.clientId }),
    ...(filters.projectId === null ? {} : { projectId: filters.projectId }),
    ...(filters.taskId === null ? {} : { taskId: filters.taskId }),
    ...(filters.tagIds.length === 0 ? {} : { tagIds: [...filters.tagIds] }),
    ...(filters.billable === "all" ? {} : { billable: filters.billable === "billable" }),
  };
}

/**
 * The report charts: hours over time, revenue by client, effective rate and budget burn. Each
 * chart has a table view with the same exact data for accessibility and screen readers.
 */
export function ReportCharts({ filters, groups, projects, locale }: ReportChartsProps) {
  const t = useTranslations("reports.charts");
  const trpc = useTRPC();
  const headingId = useId();
  const filterInput = chartFilterInput(filters);
  const timeGroupBy = timeGroupByFor(filters.groupBy);
  const reuseReportGroups = timeGroupBy === filters.groupBy;

  const hoursQuery = useQuery(
    trpc.reports.query.queryOptions(
      { ...filterInput, groupBy: timeGroupBy },
      { enabled: !reuseReportGroups },
    ),
  );
  const clientsQuery = useQuery(trpc.reports.byClient.queryOptions(filterInput));
  const effectiveRateQuery = useQuery(trpc.reports.effectiveRate.queryOptions(filterInput));
  const budgetBurnQuery = useQuery(
    trpc.reports.budgetBurn.queryOptions({
      from: filters.from,
      to: filters.to,
      ...(filters.projectId === null ? {} : { projectId: filters.projectId }),
    }),
  );

  const hoursGroups = reuseReportGroups ? groups : (hoursQuery.data ?? []);

  return (
    <section aria-labelledby={headingId} className="space-y-3">
      <h2 id={headingId} className="text-base font-semibold">
        {t("title")}
      </h2>
      <div className="grid gap-4 lg:grid-cols-2">
        <HoursOverTimeChart
          groups={hoursGroups}
          groupBy={timeGroupBy}
          locale={locale}
          loading={!reuseReportGroups && hoursQuery.isLoading}
        />
        <RevenueByClientChart
          groups={clientsQuery.data ?? []}
          locale={locale}
          loading={clientsQuery.isLoading}
        />
        <EffectiveRateChart
          rates={effectiveRateQuery.data ?? []}
          locale={locale}
          loading={effectiveRateQuery.isLoading}
        />
        <BudgetBurnChart
          burns={budgetBurnQuery.data ?? []}
          projects={projects}
          locale={locale}
          loading={budgetBurnQuery.isLoading}
        />
      </div>
      <TrpcErrorToasts
        errors={[
          hoursQuery.error,
          clientsQuery.error,
          effectiveRateQuery.error,
          budgetBurnQuery.error,
        ]}
      />
    </section>
  );
}
