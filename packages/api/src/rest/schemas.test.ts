import { describe, expect, it } from "vitest";
import { ZodError, z } from "zod";
import {
  clientCreateSchema,
  projectCreateSchema,
  timeEntryCreateSchema,
  timeEntryPatchSchema,
} from "./schemas";
import { PROBLEM_TYPES, httpProblem, jsonPointer, toProblem } from "./problem";

const ID = "11111111-1111-4111-8111-111111111111";

const PROJECT = {
  clientId: ID,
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
};

describe("project validation", () => {
  it("validates the billing mode and rounding combinations", () => {
    for (const override of [
      { billingMode: "fixed" },
      { billingMode: "day-rate" },
      { roundingKind: "step" },
    ]) {
      expect(projectCreateSchema.safeParse({ ...PROJECT, ...override }).success).toBe(false);
    }
    expect(
      projectCreateSchema.safeParse({
        ...PROJECT,
        billingMode: "fixed",
        fixedAmount: { amount: "10.00", currency: "EUR" },
      }).success,
    ).toBe(true);
    expect(
      projectCreateSchema.safeParse({
        ...PROJECT,
        billingMode: "day-rate",
        hoursPerDay: "8",
        halfDayMaxHours: "4",
      }).success,
    ).toBe(true);
    expect(
      projectCreateSchema.safeParse({
        ...PROJECT,
        roundingKind: "step",
        roundingMinutes: 15,
        roundingDirection: "nearest",
      }).success,
    ).toBe(true);
  });
});

describe("time entry validation", () => {
  it("requires a project for a task and an end after the start", () => {
    const base = {
      projectId: null,
      taskId: null,
      description: "",
      startedAt: "2026-03-02T09:00:00Z",
      endedAt: null,
      billable: true,
    };
    expect(timeEntryCreateSchema.safeParse({ ...base, taskId: ID }).success).toBe(false);
    expect(
      timeEntryCreateSchema.safeParse({
        ...base,
        endedAt: "2026-03-02T08:00:00Z",
      }).success,
    ).toBe(false);
    expect(timeEntryCreateSchema.safeParse(base).success).toBe(true);
  });

  it("validates the times of a patch when both are present", () => {
    expect(
      timeEntryPatchSchema.safeParse({
        startedAt: "2026-03-02T10:00:00Z",
        endedAt: "2026-03-02T09:00:00Z",
      }).success,
    ).toBe(false);
    expect(
      timeEntryPatchSchema.safeParse({
        startedAt: "2026-03-02T09:00:00Z",
        endedAt: "2026-03-02T10:00:00Z",
      }).success,
    ).toBe(true);
    expect(timeEntryPatchSchema.safeParse({ endedAt: null }).success).toBe(true);
  });
});

describe("problem mapping of a client", () => {
  it("points at the offending property", () => {
    const result = clientCreateSchema.safeParse({ ...PROJECT, name: "" });
    expect(result.success).toBe(false);
    if (result.success) throw new Error("expected a failure");
    expect(
      jsonPointer(
        (result.error.issues[0]?.path ?? []).map((segment) =>
          typeof segment === "number" ? segment : String(segment),
        ),
      ),
    ).toBe("/name");
  });

  it("renders numeric paths and unknown statuses", () => {
    const error = new ZodError([
      {
        code: "custom",
        message: "bad",
        path: [0, "items"],
        input: null,
      },
    ]);
    expect(toProblem(error).body.errors?.[0]?.pointer).toBe("/0/items");
    expect(toProblem(new (class extends Error {})("x")).body.title).toBe("Internal Server Error");
  });

  it("uses the fallback title for an unmapped status", () => {
    expect(toProblem(httpProblem(418, PROBLEM_TYPES.internal, "tea")).body.title).toBe("Error");
    // A zod schema with a nested array produces a numeric path segment.
    const parsed = z.array(z.object({ name: z.string() })).safeParse([{ name: 1 }]);
    expect(parsed.success).toBe(false);
  });
});
