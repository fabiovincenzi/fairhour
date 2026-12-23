import {
  billingRateUnit,
  billableAmount,
  localDateOf,
  roundDuration,
  type BillingMode,
  type BillingRate,
  type DurationRounding,
} from "@fairhour/core";
import {
  assertCurrencyCode,
  decimal,
  money,
  moneyToJson,
  parseMoney,
  price,
  type MoneyJson,
} from "@fairhour/money";

import type { BudgetDto, ProjectDto, ResolvedRateDto, TimeEntryDto } from "./types";

function isBillableStoppedEntry(entry: TimeEntryDto): boolean {
  return entry.billable && entry.endedAt !== null;
}

/**
 * Billable time tracked on a project, in whole seconds. Running entries do not count until they
 * are stopped, matching what the invoice draft builder bills.
 */
export function billableSeconds(entries: readonly TimeEntryDto[]): bigint {
  let total = 0n;
  for (const entry of entries) {
    if (isBillableStoppedEntry(entry)) total += BigInt(entry.durationSeconds);
  }
  return total;
}

function projectRounding(project: ProjectDto): DurationRounding {
  if (
    project.roundingKind === "step" &&
    project.roundingMinutes !== null &&
    project.roundingDirection !== null
  ) {
    return {
      kind: "step",
      minutes: project.roundingMinutes,
      direction: project.roundingDirection,
    };
  }
  return { kind: "none" };
}

function projectBillingMode(project: ProjectDto): BillingMode | null {
  if (project.billingMode === "hourly") return { kind: "hourly" };
  if (project.billingMode === "fixed") {
    if (project.fixedAmount === null) return null;
    return {
      kind: "fixed",
      amount: parseMoney(
        project.fixedAmount.amount,
        assertCurrencyCode(project.fixedAmount.currency),
      ),
    };
  }
  if (project.hoursPerDay === null || project.halfDayMaxHours === null) return null;
  return {
    kind: "day-rate",
    hoursPerDay: decimal(project.hoursPerDay),
    halfDayMaxHours: decimal(project.halfDayMaxHours),
  };
}

function hourlySeconds(
  entries: readonly TimeEntryDto[],
  rounding: DurationRounding,
  scope: ProjectDto["roundingScope"],
): bigint {
  if (scope === "entry") {
    let total = 0n;
    for (const entry of entries) {
      total += roundDuration(BigInt(entry.durationSeconds), rounding);
    }
    return total;
  }
  let total = 0n;
  for (const entry of entries) total += BigInt(entry.durationSeconds);
  return roundDuration(total, rounding);
}

function daySeconds(
  entries: readonly TimeEntryDto[],
  timeZone: string,
  rounding: DurationRounding,
  scope: ProjectDto["roundingScope"],
): readonly bigint[] {
  const byDay = new Map<string, { elapsed: bigint; rounded: bigint }>();
  for (const entry of entries) {
    const date = localDateOf(entry.startedAt, timeZone);
    const seconds = BigInt(entry.durationSeconds);
    const day = byDay.get(date) ?? { elapsed: 0n, rounded: 0n };
    byDay.set(date, {
      elapsed: day.elapsed + seconds,
      rounded: day.rounded + roundDuration(seconds, rounding),
    });
  }
  return [...byDay.values()].map((day) =>
    scope === "entry" ? day.rounded : roundDuration(day.elapsed, rounding),
  );
}

export interface ConsumedAmountInput {
  readonly budget: BudgetDto;
  readonly project: ProjectDto;
  readonly entries: readonly TimeEntryDto[];
  readonly rate: ResolvedRateDto | undefined;
  readonly timeZone: string;
}

/**
 * The billable amount of a project's stopped billable entries in the budget's currency, using
 * the same billing modes, duration rounding and rate resolution as an invoice (CORE-003,
 * CORE-005, CORE-009). Returns `null` when the amount cannot be measured: no applicable rate, an
 * incomplete project configuration or a currency mismatch.
 */
export function computeConsumedAmount(input: ConsumedAmountInput): MoneyJson | null {
  const { budget, project, entries, rate, timeZone } = input;
  if (budget.kind !== "amount" || budget.amount === null) return null;

  try {
    const currency = assertCurrencyCode(budget.amount.currency);
    const mode = projectBillingMode(project);
    if (mode === null) return null;
    const billable = entries.filter(isBillableStoppedEntry);

    if (mode.kind === "fixed" && billable.length === 0) {
      return moneyToJson(money(0n, currency));
    }

    let billingRate: BillingRate | undefined;
    if (mode.kind !== "fixed") {
      if (rate === undefined) return null;
      const expectedUnit = billingRateUnit(mode);
      if (expectedUnit === undefined || rate.unit !== expectedUnit) return null;
      billingRate = {
        rate: price(rate.rate.amount, assertCurrencyCode(rate.rate.currency)),
        unit: rate.unit,
      };
    }

    const rounding = projectRounding(project);
    const seconds = billable.reduce((total, entry) => total + BigInt(entry.durationSeconds), 0n);
    const secondsPerDay =
      mode.kind === "day-rate"
        ? daySeconds(billable, timeZone, rounding, project.roundingScope)
        : [];
    const hourly =
      mode.kind === "hourly" ? hourlySeconds(billable, rounding, project.roundingScope) : seconds;

    const amount = billableAmount(mode, { seconds: hourly, secondsPerDay }, billingRate, {
      currency,
      hoursScale: 2,
      hoursRounding: "halfUp",
      amountRounding: "halfUp",
    });
    return moneyToJson(amount.amount);
  } catch {
    return null;
  }
}
