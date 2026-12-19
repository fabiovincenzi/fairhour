import {
  compareDecimalStrings,
  formatSecondsAsHours,
  isPositiveDecimal,
  parseHoursToSeconds,
  parseThresholds,
} from "./format";
import type {
  BillingMode,
  BudgetDto,
  BudgetPayload,
  ClientDto,
  ProjectDto,
  ProjectPayload,
  RateDto,
  RatePayload,
  RateUnit,
  RoundingDirection,
  RoundingKind,
  RoundingScope,
  TaskDto,
  TaskPayload,
} from "./types";

export type ValidationErrors = Readonly<Record<string, string>>;

export type ValidationResult<T> =
  | { readonly ok: true; readonly payload: T }
  | { readonly ok: false; readonly errors: ValidationErrors };

const CURRENCY_PATTERN = /^[A-Z]{3}$/;
const DECIMAL_PATTERN = /^\d+(?:\.\d+)?$/;

export interface ProjectFormValues {
  readonly clientId: string;
  readonly name: string;
  readonly code: string;
  readonly description: string;
  readonly currency: string;
  readonly billingMode: BillingMode;
  readonly fixedAmount: string;
  readonly hoursPerDay: string;
  readonly halfDayMaxHours: string;
  readonly roundingKind: RoundingKind;
  readonly roundingMinutes: string;
  readonly roundingDirection: RoundingDirection | "";
  readonly roundingScope: RoundingScope;
  readonly isBillable: boolean;
  readonly startsOn: string;
  readonly endsOn: string;
}

export function emptyProjectValues(client: ClientDto | undefined): ProjectFormValues {
  return {
    clientId: client?.id ?? "",
    name: "",
    code: "",
    description: "",
    currency: client?.currency ?? "EUR",
    billingMode: "hourly",
    fixedAmount: "",
    hoursPerDay: "8",
    halfDayMaxHours: "4",
    roundingKind: "none",
    roundingMinutes: "15",
    roundingDirection: "",
    roundingScope: "entry",
    isBillable: true,
    startsOn: "",
    endsOn: "",
  };
}

export function projectValuesFromDto(project: ProjectDto): ProjectFormValues {
  return {
    clientId: project.clientId,
    name: project.name,
    code: project.code ?? "",
    description: project.description ?? "",
    currency: project.currency,
    billingMode: project.billingMode,
    fixedAmount: project.fixedAmount?.amount ?? "",
    hoursPerDay: project.hoursPerDay ?? "",
    halfDayMaxHours: project.halfDayMaxHours ?? "",
    roundingKind: project.roundingKind,
    roundingMinutes: project.roundingMinutes?.toString() ?? "",
    roundingDirection: project.roundingDirection ?? "",
    roundingScope: project.roundingScope,
    isBillable: project.isBillable,
    startsOn: project.startsOn ?? "",
    endsOn: project.endsOn ?? "",
  };
}

function parseRoundingMinutes(value: string): 6 | 15 | 30 | null {
  switch (value) {
    case "6":
      return 6;
    case "15":
      return 15;
    case "30":
      return 30;
    default:
      return null;
  }
}

export function validateProjectValues(values: ProjectFormValues): ValidationResult<ProjectPayload> {
  const errors: Record<string, string> = {};
  const name = values.name.trim();
  const code = values.code.trim();
  const currency = values.currency.trim();

  if (values.clientId.trim() === "") errors.clientId = "validation.clientRequired";
  if (name === "") errors.name = "validation.nameRequired";
  else if (name.length > 120) errors.name = "validation.nameTooLong";
  if (code.length > 120) errors.code = "validation.codeTooLong";
  if (!CURRENCY_PATTERN.test(currency)) errors.currency = "validation.currencyInvalid";

  if (values.billingMode === "fixed") {
    const amount = values.fixedAmount.trim();
    if (amount === "") errors.fixedAmount = "validation.fixedAmountRequired";
    else if (!DECIMAL_PATTERN.test(amount) || !isPositiveDecimal(amount)) {
      errors.fixedAmount = "validation.amountInvalid";
    }
  }

  if (values.billingMode === "day-rate") {
    const hours = values.hoursPerDay.trim();
    const halfDay = values.halfDayMaxHours.trim();
    const hoursValid = DECIMAL_PATTERN.test(hours) && isPositiveDecimal(hours);
    if (!hoursValid) errors.hoursPerDay = "validation.hoursInvalid";
    const halfDayComparison = compareDecimalStrings(halfDay, "0");
    if (
      !DECIMAL_PATTERN.test(halfDay) ||
      halfDayComparison === null ||
      halfDayComparison <= 0 ||
      (hoursValid && (compareDecimalStrings(halfDay, hours) ?? 1) > 0)
    ) {
      errors.halfDayMaxHours = "validation.halfDayInvalid";
    }
  }

  if (values.roundingKind === "step") {
    if (parseRoundingMinutes(values.roundingMinutes) === null || values.roundingDirection === "") {
      errors.roundingKind = "validation.roundingInvalid";
    }
  }

  if (values.startsOn !== "" && values.endsOn !== "" && values.endsOn < values.startsOn) {
    errors.endsOn = "validation.endBeforeStart";
  }

  if (Object.keys(errors).length > 0) return { ok: false, errors };

  const roundingMinutes =
    values.roundingKind === "step" ? parseRoundingMinutes(values.roundingMinutes) : null;
  const payload: ProjectPayload = {
    clientId: values.clientId.trim(),
    name,
    code: code === "" ? null : code,
    description: values.description.trim() === "" ? null : values.description.trim(),
    currency,
    billingMode: values.billingMode,
    fixedAmount:
      values.billingMode === "fixed" ? { amount: values.fixedAmount.trim(), currency } : null,
    hoursPerDay: values.billingMode === "day-rate" ? values.hoursPerDay.trim() : null,
    halfDayMaxHours: values.billingMode === "day-rate" ? values.halfDayMaxHours.trim() : null,
    roundingKind: values.roundingKind,
    roundingMinutes,
    roundingDirection:
      values.roundingKind === "step" && values.roundingDirection !== ""
        ? values.roundingDirection
        : null,
    roundingScope: values.roundingScope,
    isBillable: values.isBillable,
    color: null,
    startsOn: values.startsOn === "" ? null : values.startsOn,
    endsOn: values.endsOn === "" ? null : values.endsOn,
  };
  return { ok: true, payload };
}

/** Rebuild a create payload from a project row, used to undo a deletion. */
export function projectDtoToPayload(project: ProjectDto): ProjectPayload {
  return {
    clientId: project.clientId,
    name: project.name,
    code: project.code,
    description: project.description,
    currency: project.currency,
    billingMode: project.billingMode,
    fixedAmount: project.fixedAmount,
    hoursPerDay: project.hoursPerDay,
    halfDayMaxHours: project.halfDayMaxHours,
    roundingKind: project.roundingKind,
    roundingMinutes: project.roundingMinutes,
    roundingDirection: project.roundingDirection,
    roundingScope: project.roundingScope,
    isBillable: project.isBillable,
    color: project.color,
    startsOn: project.startsOn,
    endsOn: project.endsOn,
  };
}

export interface TaskFormValues {
  readonly name: string;
  readonly description: string;
  readonly estimateHours: string;
  readonly isBillable: boolean;
  readonly position: number;
}

export function emptyTaskValues(position: number): TaskFormValues {
  return { name: "", description: "", estimateHours: "", isBillable: true, position };
}

export function taskValuesFromDto(task: TaskDto): TaskFormValues {
  return {
    name: task.name,
    description: task.description ?? "",
    estimateHours:
      task.estimateSeconds === null ? "" : formatSecondsAsHours(BigInt(task.estimateSeconds)),
    isBillable: task.isBillable,
    position: task.position,
  };
}

export function validateTaskValues(
  values: TaskFormValues,
  projectId: string,
  existing?: TaskDto,
): ValidationResult<TaskPayload> {
  const errors: Record<string, string> = {};
  const name = values.name.trim();
  if (name === "") errors.name = "validation.nameRequired";
  else if (name.length > 120) errors.name = "validation.nameTooLong";

  let estimateSeconds: string | null = null;
  const estimateHours = values.estimateHours.trim();
  if (estimateHours !== "") {
    const originalHours =
      existing === undefined ? undefined : taskValuesFromDto(existing).estimateHours;
    if (existing !== undefined && originalHours === estimateHours) {
      estimateSeconds = existing.estimateSeconds;
    } else {
      const parsed = parseHoursToSeconds(estimateHours);
      if (parsed === null) errors.estimateHours = "validation.estimateInvalid";
      else estimateSeconds = parsed.toString();
    }
  }

  if (Object.keys(errors).length > 0) return { ok: false, errors };

  return {
    ok: true,
    payload: {
      projectId,
      name,
      description: values.description.trim() === "" ? null : values.description.trim(),
      estimateSeconds,
      isBillable: values.isBillable,
      position: values.position,
    },
  };
}

/** Rebuild a create payload from a task row, used to undo a deletion. */
export function taskDtoToPayload(task: TaskDto): TaskPayload {
  return {
    projectId: task.projectId,
    name: task.name,
    description: task.description,
    estimateSeconds: task.estimateSeconds,
    isBillable: task.isBillable,
    position: task.position,
  };
}

export interface RateFormValues {
  readonly amount: string;
  readonly currency: string;
  readonly unit: RateUnit;
}

export function rateValuesFromDto(
  rate: RateDto | undefined,
  defaultCurrency: string,
  defaultUnit: RateUnit,
): RateFormValues {
  if (rate === undefined) return { amount: "", currency: defaultCurrency, unit: defaultUnit };
  return { amount: rate.amount, currency: rate.currency, unit: rate.unit };
}

export type RateTarget =
  | { readonly scope: "project"; readonly projectId: string }
  | { readonly scope: "task"; readonly taskId: string };

export function validateRateValues(
  values: RateFormValues,
  target: RateTarget,
): ValidationResult<RatePayload> {
  const errors: Record<string, string> = {};
  const amount = values.amount.trim();
  const currency = values.currency.trim();
  if (!DECIMAL_PATTERN.test(amount)) errors.amount = "validation.rateInvalid";
  if (!CURRENCY_PATTERN.test(currency)) errors.currency = "validation.currencyInvalid";
  if (Object.keys(errors).length > 0) return { ok: false, errors };

  if (target.scope === "project") {
    return {
      ok: true,
      payload: {
        scope: "project",
        projectId: target.projectId,
        unit: values.unit,
        amount,
        currency,
      },
    };
  }
  return {
    ok: true,
    payload: {
      scope: "task",
      taskId: target.taskId,
      unit: values.unit,
      amount,
      currency,
    },
  };
}

export interface BudgetFormValues {
  readonly kind: "hours" | "amount";
  readonly hours: string;
  readonly amount: string;
  readonly currency: string;
  readonly thresholds: string;
}

export function emptyBudgetValues(currency: string): BudgetFormValues {
  return { kind: "hours", hours: "", amount: "", currency, thresholds: "0.8, 1" };
}

export function budgetValuesFromDto(
  budget: BudgetDto | undefined,
  currency: string,
): BudgetFormValues {
  if (budget === undefined) return emptyBudgetValues(currency);
  return {
    kind: budget.kind,
    hours: budget.seconds === null ? "" : formatSecondsAsHours(BigInt(budget.seconds)),
    amount: budget.amount?.amount ?? "",
    currency: budget.amount?.currency ?? currency,
    thresholds: budget.thresholds.join(", "),
  };
}

export function validateBudgetValues(
  values: BudgetFormValues,
  projectId: string,
): ValidationResult<BudgetPayload> {
  const errors: Record<string, string> = {};
  const thresholds = parseThresholds(values.thresholds);
  if (thresholds === null) errors.thresholds = "validation.thresholdsInvalid";

  if (values.kind === "hours") {
    const seconds = parseHoursToSeconds(values.hours);
    if (seconds === null || seconds <= 0n) errors.hours = "validation.budgetInvalid";
    if (Object.keys(errors).length > 0 || seconds === null) return { ok: false, errors };
    return {
      ok: true,
      payload: {
        projectId,
        kind: "hours",
        seconds: seconds.toString(),
        ...(thresholds === null ? {} : { thresholds }),
      },
    };
  }

  const amount = values.amount.trim();
  const currency = values.currency.trim();
  if (!DECIMAL_PATTERN.test(amount) || !isPositiveDecimal(amount)) {
    errors.amount = "validation.budgetInvalid";
  }
  if (!CURRENCY_PATTERN.test(currency)) errors.currency = "validation.currencyInvalid";
  if (Object.keys(errors).length > 0 || thresholds === null) return { ok: false, errors };
  return {
    ok: true,
    payload: {
      projectId,
      kind: "amount",
      amount: { amount, currency },
      thresholds,
    },
  };
}
