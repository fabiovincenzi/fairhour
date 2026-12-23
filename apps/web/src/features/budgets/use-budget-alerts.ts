"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { consumedIncreased, newlyCrossedThresholds } from "./alerts";
import type { BudgetStatusDto } from "./types";

export interface BudgetAlert {
  readonly id: number;
  readonly threshold: string;
  readonly projectName: string;
}

export interface BudgetAlertsState {
  readonly alerts: readonly BudgetAlert[];
  readonly dismiss: (id: number) => void;
}

export interface UseBudgetAlertsInput {
  readonly budgetId: string;
  readonly projectName: string;
  readonly status: BudgetStatusDto | undefined;
}

interface PreviousStatus {
  readonly budgetId: string;
  readonly status: BudgetStatusDto;
}

/**
 * Turns budget status updates into threshold alerts. Opening a project that is already over
 * budget never alerts: an alert fires only when the same budget's consumption grows and crosses
 * a threshold it had not crossed before.
 */
export function useBudgetAlerts({
  budgetId,
  projectName,
  status,
}: UseBudgetAlertsInput): BudgetAlertsState {
  const [alerts, setAlerts] = useState<readonly BudgetAlert[]>([]);
  const previousRef = useRef<PreviousStatus | null>(null);
  const nextIdRef = useRef(0);

  useEffect(() => {
    if (status === undefined) return;
    const previous = previousRef.current;
    if (previous?.budgetId !== budgetId) {
      if (previous !== null) setAlerts([]);
      previousRef.current = { budgetId, status };
      return;
    }

    const crossed = consumedIncreased(previous.status, status)
      ? newlyCrossedThresholds(previous.status.crossed, status.crossed)
      : [];
    previousRef.current = { budgetId, status };
    if (crossed.length === 0) return;

    setAlerts((current) => [
      ...current,
      ...crossed.map((threshold) => ({
        id: nextIdRef.current++,
        threshold,
        projectName,
      })),
    ]);
  }, [budgetId, projectName, status]);

  const dismiss = useCallback((id: number) => {
    setAlerts((current) => current.filter((item) => item.id !== id));
  }, []);

  return { alerts, dismiss };
}
