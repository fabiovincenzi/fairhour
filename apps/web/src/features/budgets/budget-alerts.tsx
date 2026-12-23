"use client";

import {
  Toast,
  ToastClose,
  ToastDescription,
  ToastProvider,
  ToastTitle,
  ToastViewport,
} from "@fairhour/ui";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { reachesFullBudget } from "./alerts";
import { formatThresholdPercent } from "../projects/format";
import { useBudgetAlerts, type BudgetAlert } from "./use-budget-alerts";
import type { BudgetStatusDto } from "./types";

function BudgetAlertToast({
  alert,
  onClose,
}: {
  readonly alert: BudgetAlert;
  readonly onClose: (id: number) => void;
}) {
  const t = useTranslations("budgets");
  const [open, setOpen] = useState(true);
  const threshold = formatThresholdPercent(alert.threshold);

  return (
    <Toast
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) onClose(alert.id);
      }}
      variant={reachesFullBudget(alert.threshold) ? "danger" : "warning"}
    >
      <div className="grid gap-1">
        <ToastTitle>{t("alert.title", { threshold })}</ToastTitle>
        <ToastDescription>
          {t("alert.description", { project: alert.projectName, threshold })}
        </ToastDescription>
      </div>
      <ToastClose label={t("alert.close")} />
    </Toast>
  );
}

export interface BudgetAlertsProps {
  readonly budgetId: string;
  readonly projectName: string;
  readonly status: BudgetStatusDto | undefined;
}

/** Shows a toast for each threshold a new time entry crosses on a project's budget. */
export function BudgetAlerts({ budgetId, projectName, status }: BudgetAlertsProps) {
  const { alerts, dismiss } = useBudgetAlerts({ budgetId, projectName, status });
  if (alerts.length === 0) return null;

  return (
    <ToastProvider swipeDirection="right">
      {alerts.map((alert) => (
        <BudgetAlertToast key={alert.id} alert={alert} onClose={dismiss} />
      ))}
      <ToastViewport />
    </ToastProvider>
  );
}
