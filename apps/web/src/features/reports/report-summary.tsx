"use client";

import { formatMoney } from "@fairhour/money";
import { Card, CardContent } from "@fairhour/ui";
import { useTranslations } from "next-intl";

import { formatSecondsAsHours } from "../projects/format";
import type { ReportTotals } from "./totals";

export interface ReportSummaryProps {
  readonly totals: ReportTotals;
  readonly locale: string;
}

/** Totals of the filtered report: exact hours and exact billable amounts per currency. */
export function ReportSummary({ totals, locale }: ReportSummaryProps) {
  const t = useTranslations("reports");

  return (
    <section aria-label={t("totals.title")} className="grid gap-3 sm:grid-cols-3">
      <Card>
        <CardContent className="space-y-1 p-4">
          <p className="text-sm text-muted-foreground">{t("totals.totalHours")}</p>
          <p className="text-2xl font-semibold tracking-tight">
            {t("totals.hoursValue", { hours: formatSecondsAsHours(totals.seconds) })}
          </p>
        </CardContent>
      </Card>
      <Card>
        <CardContent className="space-y-1 p-4">
          <p className="text-sm text-muted-foreground">{t("totals.billableHours")}</p>
          <p className="text-2xl font-semibold tracking-tight">
            {t("totals.hoursValue", { hours: formatSecondsAsHours(totals.billableSeconds) })}
          </p>
        </CardContent>
      </Card>
      <Card>
        <CardContent className="space-y-1 p-4">
          <p className="text-sm text-muted-foreground">{t("totals.amounts")}</p>
          {totals.amounts.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t("totals.noAmounts")}</p>
          ) : (
            <ul className="space-y-1">
              {totals.amounts.map((amount) => (
                <li key={amount.currency} className="text-2xl font-semibold tracking-tight">
                  {formatMoney(amount, locale)}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </section>
  );
}
