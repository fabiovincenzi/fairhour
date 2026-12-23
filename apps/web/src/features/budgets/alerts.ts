import { compareDecimalStrings } from "../projects/format";
import type { BudgetStatusDto } from "./types";

/**
 * Thresholds reached now that were not reached in the previous status. Comparing the exact
 * decimal strings keeps custom thresholds (`"0.8000"` equals `"0.8"`) from alerting twice.
 */
export function newlyCrossedThresholds(
  previous: readonly string[],
  current: readonly string[],
): readonly string[] {
  return current.filter(
    (value) => !previous.some((old) => compareDecimalStrings(old, value) === 0),
  );
}

/** Whether the same budget saw more consumption than in the previous status. */
export function consumedIncreased(previous: BudgetStatusDto, current: BudgetStatusDto): boolean {
  if (previous.kind !== current.kind) return false;
  if (previous.kind === "hours" && current.kind === "hours") {
    return (
      previous.budget === current.budget && BigInt(current.consumed) > BigInt(previous.consumed)
    );
  }
  if (previous.kind === "amount" && current.kind === "amount") {
    if (
      previous.budget.amount !== current.budget.amount ||
      previous.budget.currency !== current.budget.currency ||
      previous.consumed.currency !== current.consumed.currency
    ) {
      return false;
    }
    return (compareDecimalStrings(current.consumed.amount, previous.consumed.amount) ?? 0) > 0;
  }
  return false;
}

/** Whether a threshold is at or above the whole budget (100% or more). */
export function reachesFullBudget(threshold: string): boolean {
  return (compareDecimalStrings(threshold, "1") ?? -1) >= 0;
}
