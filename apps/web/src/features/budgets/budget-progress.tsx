"use client";

import { useLocale, useTranslations } from "next-intl";

import {
  formatMoneyAmount,
  formatSecondsAsHours,
  formatThresholdPercent,
} from "../projects/format";
import type { BudgetStatusDto } from "./types";

function percentOf(ratio: string): number {
  const value = Number(ratio) * 100;
  if (!Number.isFinite(value)) return 0;
  return Math.min(100, Math.max(0, value));
}

export interface BudgetProgressBarProps {
  readonly status: BudgetStatusDto;
}

/**
 * The budget burn as a progress bar with visible text and an accessible text alternative
 * (`aria-valuetext`) that states the exact percentage, consumption and remaining amount.
 */
export function BudgetProgressBar({ status }: BudgetProgressBarProps) {
  const t = useTranslations("budgets");
  const locale = useLocale();
  const percent = formatThresholdPercent(status.ratio);

  let summary: string;
  let balance: string;
  if (status.kind === "hours") {
    summary = t("burn.hoursSummary", {
      consumed: formatSecondsAsHours(BigInt(status.consumed)),
      budget: formatSecondsAsHours(BigInt(status.budget)),
      percent,
    });
    const remaining = BigInt(status.remaining);
    balance =
      remaining < 0n
        ? t("burn.overHours", { over: formatSecondsAsHours(-remaining) })
        : t("burn.remainingHours", { remaining: formatSecondsAsHours(remaining) });
  } else {
    summary = t("burn.amountSummary", {
      consumed: formatMoneyAmount(status.consumed.amount, status.consumed.currency, locale),
      budget: formatMoneyAmount(status.budget.amount, status.budget.currency, locale),
      percent,
    });
    const remaining = status.remaining;
    const over = remaining.amount.startsWith("-");
    const amount = formatMoneyAmount(
      over && remaining.amount.startsWith("-") ? remaining.amount.slice(1) : remaining.amount,
      remaining.currency,
      locale,
    );
    balance = over
      ? t("burn.overAmount", { over: amount })
      : t("burn.remainingAmount", { remaining: amount });
  }

  const percentValue = percentOf(status.ratio);
  const barClassName =
    percentValue >= 100
      ? "h-full rounded-full bg-danger"
      : status.crossed.length > 0
        ? "h-full rounded-full bg-warning"
        : "h-full rounded-full bg-primary";

  return (
    <div className="space-y-2">
      <div
        role="progressbar"
        aria-label={t("burn.label")}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percentValue}
        aria-valuetext={t("burn.textAlternative", { summary, balance })}
        className="h-2 w-full overflow-hidden rounded-full bg-muted"
      >
        <div className={barClassName} style={{ width: `${percentValue}%` }} />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
        <p>{summary}</p>
        <p className="text-muted-foreground">{balance}</p>
      </div>
    </div>
  );
}
