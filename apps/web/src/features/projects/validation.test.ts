import { describe, expect, it } from "vitest";

import type { BudgetDto, ClientDto, ProjectDto, RateDto, TaskDto } from "./types";
import {
  budgetValuesFromDto,
  emptyBudgetValues,
  emptyProjectValues,
  emptyTaskValues,
  projectDtoToPayload,
  projectValuesFromDto,
  rateValuesFromDto,
  taskDtoToPayload,
  taskValuesFromDto,
  validateBudgetValues,
  validateProjectValues,
  validateRateValues,
  validateTaskValues,
} from "./validation";

const client = {
  id: "client-1",
  name: "Acme",
  currency: "EUR",
  archivedAt: null,
} as unknown as ClientDto;

function project(overrides: Partial<ProjectDto> = {}): ProjectDto {
  return {
    id: "project-1",
    workspaceId: "workspace-1",
    clientId: "client-1",
    name: "Website",
    code: "WEB",
    description: null,
    currency: "EUR",
    billingMode: "hourly",
    fixedAmount: null,
    hoursPerDay: null,
    halfDayMaxHours: null,
    roundingKind: "none",
    roundingMinutes: null,
    roundingDirection: null,
    roundingScope: "entry",
    isBillable: true,
    color: null,
    startsOn: null,
    endsOn: null,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    createdBy: null,
    updatedBy: null,
    archivedAt: null,
    archivedBy: null,
    ...overrides,
  };
}

function task(overrides: Partial<TaskDto> = {}): TaskDto {
  return {
    id: "task-1",
    workspaceId: "workspace-1",
    projectId: "project-1",
    name: "Design",
    description: null,
    estimateSeconds: "3600",
    isBillable: true,
    position: 2,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    createdBy: null,
    updatedBy: null,
    archivedAt: null,
    archivedBy: null,
    ...overrides,
  };
}

function rate(overrides: Partial<RateDto> = {}): RateDto {
  return {
    id: "rate-1",
    workspaceId: "workspace-1",
    scope: "project",
    clientId: null,
    projectId: "project-1",
    taskId: null,
    unit: "hour",
    amount: "70.00000000",
    currency: "EUR",
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    createdBy: null,
    updatedBy: null,
    archivedAt: null,
    archivedBy: null,
    ...overrides,
  };
}

function budget(overrides: Partial<BudgetDto> = {}): BudgetDto {
  return {
    id: "budget-1",
    workspaceId: "workspace-1",
    projectId: "project-1",
    kind: "hours",
    seconds: "144000",
    amount: null,
    thresholds: ["0.8000", "1.0000"],
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    createdBy: null,
    updatedBy: null,
    archivedAt: null,
    archivedBy: null,
    ...overrides,
  };
}

describe("project form validation", () => {
  it("defaults from the client and validates the name", () => {
    const values = emptyProjectValues(client);
    expect(values).toMatchObject({ clientId: "client-1", currency: "EUR", billingMode: "hourly" });

    const invalid = validateProjectValues(values);
    expect(invalid.ok).toBe(false);
    if (!invalid.ok) expect(invalid.errors.name).toBe("validation.nameRequired");

    const valid = validateProjectValues({ ...values, name: "Website" });
    expect(valid).toEqual({
      ok: true,
      payload: {
        clientId: "client-1",
        name: "Website",
        code: null,
        description: null,
        currency: "EUR",
        billingMode: "hourly",
        fixedAmount: null,
        hoursPerDay: null,
        halfDayMaxHours: null,
        roundingKind: "none",
        roundingMinutes: null,
        roundingDirection: null,
        roundingScope: "entry",
        isBillable: true,
        color: null,
        startsOn: null,
        endsOn: null,
      },
    });
  });

  it("requires a fixed amount for fixed-price projects", () => {
    const values = {
      ...emptyProjectValues(client),
      name: "Retainer",
      billingMode: "fixed" as const,
    };
    const missing = validateProjectValues(values);
    expect(missing.ok).toBe(false);
    if (!missing.ok) expect(missing.errors.fixedAmount).toBe("validation.fixedAmountRequired");

    const valid = validateProjectValues({ ...values, fixedAmount: "1500.00" });
    expect(valid.ok).toBe(true);
    if (valid.ok) {
      expect(valid.payload.fixedAmount).toEqual({ amount: "1500.00", currency: "EUR" });
      expect(valid.payload.hoursPerDay).toBeNull();
    }
  });

  it("validates day-rate hours and step rounding", () => {
    const base = {
      ...emptyProjectValues(client),
      name: "Day work",
      billingMode: "day-rate" as const,
      roundingKind: "step" as const,
    };
    const invalid = validateProjectValues({ ...base, halfDayMaxHours: "9" });
    expect(invalid.ok).toBe(false);
    if (!invalid.ok) {
      expect(invalid.errors.halfDayMaxHours).toBe("validation.halfDayInvalid");
      expect(invalid.errors.roundingKind).toBe("validation.roundingInvalid");
    }

    const valid = validateProjectValues({
      ...base,
      startsOn: "2026-02-01",
      endsOn: "2026-02-28",
      roundingMinutes: "15",
      roundingDirection: "up",
    });
    expect(valid.ok).toBe(true);
    if (valid.ok) {
      expect(valid.payload.hoursPerDay).toBe("8");
      expect(valid.payload.halfDayMaxHours).toBe("4");
      expect(valid.payload.roundingMinutes).toBe(15);
      expect(valid.payload.roundingDirection).toBe("up");
    }
  });

  it("rejects an end date before the start date", () => {
    const result = validateProjectValues({
      ...emptyProjectValues(client),
      name: "Dates",
      startsOn: "2026-03-10",
      endsOn: "2026-03-01",
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.endsOn).toBe("validation.endBeforeStart");
  });

  it("round-trips a project DTO into a create payload", () => {
    const dto = project({
      fixedAmount: { amount: "1500.00", currency: "EUR" },
      billingMode: "fixed",
    });
    expect(projectDtoToPayload(dto)).toMatchObject({
      clientId: "client-1",
      name: "Website",
      billingMode: "fixed",
      fixedAmount: { amount: "1500.00", currency: "EUR" },
      code: "WEB",
    });
    expect(projectValuesFromDto(dto).fixedAmount).toBe("1500.00");
  });
});

describe("task form validation", () => {
  it("builds a task payload from decimal hours", () => {
    const result = validateTaskValues(
      { ...emptyTaskValues(3), name: " Design ", estimateHours: "1.5" },
      "project-1",
    );
    expect(result).toEqual({
      ok: true,
      payload: {
        projectId: "project-1",
        name: "Design",
        description: null,
        estimateSeconds: "5400",
        isBillable: true,
        position: 3,
      },
    });
  });

  it("rejects sub-second estimates", () => {
    const result = validateTaskValues(
      { ...emptyTaskValues(0), name: "Design", estimateHours: "0.001" },
      "project-1",
    );
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.errors.estimateHours).toBe("validation.estimateInvalid");
  });

  it("keeps an existing estimate when the formatted hours did not change", () => {
    const existing = task({ estimateSeconds: "1" });
    const values = taskValuesFromDto(existing);
    const result = validateTaskValues(values, "project-1", existing);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.payload.estimateSeconds).toBe("1");
    expect(taskDtoToPayload(existing).estimateSeconds).toBe("1");
  });
});

describe("rate form validation", () => {
  it("builds project and task rate payloads", () => {
    expect(
      validateRateValues(
        { amount: "70", currency: "EUR", unit: "hour" },
        { scope: "project", projectId: "project-1" },
      ),
    ).toEqual({
      ok: true,
      payload: {
        scope: "project",
        projectId: "project-1",
        unit: "hour",
        amount: "70",
        currency: "EUR",
      },
    });
    expect(
      validateRateValues(
        { amount: "0", currency: "EUR", unit: "day" },
        { scope: "task", taskId: "task-1" },
      ),
    ).toEqual({
      ok: true,
      payload: {
        scope: "task",
        taskId: "task-1",
        unit: "day",
        amount: "0",
        currency: "EUR",
      },
    });
  });

  it("rejects malformed rates and fills defaults from an existing rate", () => {
    const invalid = validateRateValues(
      { amount: "-5", currency: "eur", unit: "hour" },
      { scope: "project", projectId: "project-1" },
    );
    expect(invalid.ok).toBe(false);
    if (!invalid.ok) {
      expect(invalid.errors.amount).toBe("validation.rateInvalid");
      expect(invalid.errors.currency).toBe("validation.currencyInvalid");
    }
    expect(rateValuesFromDto(rate({ unit: "day" }), "USD", "hour")).toEqual({
      amount: "70.00000000",
      currency: "EUR",
      unit: "day",
    });
  });
});

describe("budget form validation", () => {
  it("builds an hours budget with parsed thresholds", () => {
    const values = { ...emptyBudgetValues("EUR"), hours: "40" };
    expect(validateBudgetValues(values, "project-1")).toEqual({
      ok: true,
      payload: {
        projectId: "project-1",
        kind: "hours",
        seconds: "144000",
        thresholds: ["0.8", "1"],
      },
    });
  });

  it("builds an amount budget and validates thresholds", () => {
    const values = {
      ...emptyBudgetValues("EUR"),
      kind: "amount" as const,
      amount: "1000.00",
      currency: "USD",
      thresholds: "0.5, 1",
    };
    expect(validateBudgetValues(values, "project-1")).toEqual({
      ok: true,
      payload: {
        projectId: "project-1",
        kind: "amount",
        amount: { amount: "1000.00", currency: "USD" },
        thresholds: ["0.5", "1"],
      },
    });

    const invalid = validateBudgetValues({ ...values, thresholds: "0, x" }, "project-1");
    expect(invalid.ok).toBe(false);
    if (!invalid.ok) expect(invalid.errors.thresholds).toBe("validation.thresholdsInvalid");
  });

  it("fills the form from an existing budget", () => {
    expect(budgetValuesFromDto(budget(), "EUR")).toEqual({
      kind: "hours",
      hours: "40",
      amount: "",
      currency: "EUR",
      thresholds: "0.8000, 1.0000",
    });
  });
});
