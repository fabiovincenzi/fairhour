"use client";

import { Skeleton } from "@fairhour/ui";
import { useLocale, useTranslations } from "next-intl";

import { formatRateAmount, formatRateWithUnit } from "./format";
import type { ResolvedRateDto } from "./types";

export interface RateInheritanceProps {
  readonly context: "project" | "task";
  readonly resolved: ResolvedRateDto | undefined;
  readonly loading?: boolean;
}

function messageKey(context: "project" | "task", source: ResolvedRateDto["source"]): string {
  if (source === "task") return "rate.setOnTask";
  if (source === "project") {
    return context === "task" ? "rate.inheritedFromProject" : "rate.setOnProject";
  }
  if (source === "client") return "rate.inheritedFromClient";
  return "rate.inheritedFromWorkspace";
}

/** Shows the resolved rate and the level it was inherited from. */
export function RateInheritance({ context, resolved, loading = false }: RateInheritanceProps) {
  const t = useTranslations("projects");
  const locale = useLocale();

  if (loading) {
    return (
      <div role="status" className="flex items-center">
        <Skeleton className="h-4 w-40 max-w-full" />
        <span className="sr-only">{t("rate.loading")}</span>
      </div>
    );
  }
  if (resolved === undefined) {
    return <p className="text-sm text-muted-foreground">{t("rate.unavailable")}</p>;
  }

  const amount = formatRateAmount(resolved.rate.amount, resolved.rate.currency, locale);
  const rate = formatRateWithUnit(amount, resolved.unit, {
    hour: t("rate.hourSuffix"),
    day: t("rate.daySuffix"),
  });

  return (
    <p className="text-sm text-muted-foreground">
      {t(messageKey(context, resolved.source), { rate })}
    </p>
  );
}
