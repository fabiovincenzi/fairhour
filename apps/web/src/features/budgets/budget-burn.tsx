"use client";

import { Skeleton } from "@fairhour/ui";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useTimeZone, useTranslations } from "next-intl";
import { useEffect, useMemo } from "react";

import { BudgetAlerts } from "./budget-alerts";
import { BudgetProgressBar } from "./budget-progress";
import { billableSeconds, computeConsumedAmount } from "./usage";
import type { BudgetDto, BudgetStatusDto, ProjectDto } from "./types";
import { useTRPC } from "@/lib/trpc/client";

const ENTRIES_FROM = "1970-01-01";
const ENTRIES_TO = "2999-12-31";

export interface BudgetBurnProps {
  readonly project: ProjectDto;
  readonly budget: BudgetDto;
}

interface BudgetStatusInputFields {
  readonly consumedSeconds?: string;
  readonly consumedAmount?: { readonly amount: string; readonly currency: string };
}

/**
 * Budget burn for one project: sums its billable entries, asks `budgets.status` for the burn and
 * renders the progress bar plus threshold toasts. New entries invalidating `entries.list` update
 * the consumption and trigger a toast when a threshold is crossed.
 */
export function BudgetBurn({ project, budget }: BudgetBurnProps) {
  const t = useTranslations("budgets");
  const timeZone = useTimeZone() ?? "UTC";
  const trpc = useTRPC();

  const entriesQuery = useInfiniteQuery(
    trpc.entries.list.infiniteQueryOptions(
      {
        projectId: project.id,
        billable: true,
        from: ENTRIES_FROM,
        to: ENTRIES_TO,
        limit: 200,
      },
      { getNextPageParam: (lastPage) => lastPage.nextCursor },
    ),
  );
  const { hasNextPage, isFetchingNextPage, fetchNextPage } = entriesQuery;
  useEffect(() => {
    if (hasNextPage && !isFetchingNextPage) void fetchNextPage();
  }, [fetchNextPage, hasNextPage, isFetchingNextPage]);

  const needsRate = budget.kind === "amount" && project.billingMode !== "fixed";
  const rateUnit = project.billingMode === "day-rate" ? "day" : "hour";
  const rateQuery = useQuery(
    trpc.rates.resolve.queryOptions(
      {
        clientId: project.clientId,
        projectId: project.id,
        unit: rateUnit,
        currency: budget.amount?.currency ?? project.currency,
      },
      { enabled: needsRate },
    ),
  );

  const entries = useMemo(
    () => entriesQuery.data?.pages.flatMap((page) => page.items) ?? [],
    [entriesQuery.data],
  );

  const consumedInput = useMemo<BudgetStatusInputFields | null>(() => {
    if (entriesQuery.data === undefined) return null;
    if (budget.kind === "hours") {
      return { consumedSeconds: billableSeconds(entries).toString() };
    }
    if (needsRate && rateQuery.data === undefined) return null;
    const consumedAmount = computeConsumedAmount({
      budget,
      project,
      entries,
      rate: rateQuery.data,
      timeZone,
    });
    return consumedAmount === null ? null : { consumedAmount };
  }, [budget, entries, entriesQuery.data, needsRate, project, rateQuery.data, timeZone]);

  const statusQuery = useQuery({
    ...trpc.budgets.status.queryOptions(
      consumedInput === null ? { id: budget.id } : { id: budget.id, ...consumedInput },
    ),
    enabled: consumedInput !== null,
    // Keep the previous burn mounted while the new consumption is re-measured so that the
    // alert hook still sees the transition to the new crossed thresholds.
    placeholderData: (previous) => previous,
  });

  if (entriesQuery.isLoading || (needsRate && rateQuery.isLoading)) {
    return (
      <div role="status" className="space-y-2">
        <Skeleton className="h-4 w-48" />
        <Skeleton className="h-2 w-full" />
        <span className="sr-only">{t("burn.loading")}</span>
      </div>
    );
  }

  const status: BudgetStatusDto | undefined = statusQuery.data;
  if (status === undefined) {
    const waiting = consumedInput !== null && statusQuery.isPending;
    if (waiting) {
      return (
        <div role="status" className="space-y-2">
          <Skeleton className="h-4 w-48" />
          <Skeleton className="h-2 w-full" />
          <span className="sr-only">{t("burn.loading")}</span>
        </div>
      );
    }
    return <p className="text-sm text-muted-foreground">{t("burn.unavailable")}</p>;
  }

  return (
    <div className="space-y-3">
      <BudgetProgressBar status={status} />
      <BudgetAlerts budgetId={budget.id} projectName={project.name} status={status} />
    </div>
  );
}
