import { budgetStatus } from "@fairhour/core";
import { BudgetsRepository, type Budget } from "@fairhour/db";
import { decimalToString, moneyToJson } from "@fairhour/money";
import { moneyJsonSchema, decimalSchema } from "@fairhour/money/zod";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { permittedProcedure } from "../permissions";
import { router } from "../trpc";
import {
  archiveDtoFields,
  auditDtoFields,
  compact,
  decimalDtoSchema,
  idInput,
  listInputFields,
  moneyDtoSchema,
  toMoneyDto,
  workspaceScope,
} from "./shared";

const secondsInput = z
  .union([
    z.string().regex(/^\d+$/, "Expected a whole number of seconds"),
    z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
  ])
  .transform((value) => BigInt(value));

const integerString = z.string().regex(/^-?\d+$/, "Expected a whole number");

/** Input of `budgets.list`: the project and archive filters plus cursor pagination. */
export const budgetListInput = z
  .object({ ...listInputFields, projectId: z.uuid().optional() })
  .strict()
  .optional();

/** Input of `budgets.upsert`: one hours or amount budget for a project. */
export const budgetUpsertInput = z
  .object({
    projectId: z.uuid(),
    kind: z.enum(["hours", "amount"]),
    seconds: secondsInput.optional(),
    amount: moneyJsonSchema.optional(),
    thresholds: z.array(decimalSchema).min(1).optional(),
  })
  .strict();

/** Input of `budgets.forProject`: the project whose active budget to read. */
export const budgetForProjectInput = z.object({ projectId: z.uuid() }).strict();

/** Input of `budgets.status`: the budget and the usage the caller measured against it. */
export const budgetStatusInput = z
  .object({
    id: z.uuid(),
    consumedSeconds: secondsInput.optional(),
    consumedAmount: moneyJsonSchema.optional(),
  })
  .strict();

/** A budget as the API returns it: seconds, money and thresholds are exact strings. */
export const budgetOutput = z.object({
  id: z.uuid(),
  workspaceId: z.uuid(),
  projectId: z.uuid(),
  kind: z.enum(["hours", "amount"]),
  seconds: integerString.nullable(),
  amount: moneyDtoSchema.nullable(),
  thresholds: z.array(decimalDtoSchema),
  ...auditDtoFields,
  ...archiveDtoFields,
});

/** The burn of a budget: consumed, remaining, ratio and the thresholds that were crossed. */
export const budgetStatusOutput = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("hours"),
    budget: integerString,
    consumed: integerString,
    remaining: integerString,
    ratio: decimalDtoSchema,
    crossed: z.array(decimalDtoSchema),
  }),
  z.object({
    kind: z.literal("amount"),
    budget: moneyDtoSchema,
    consumed: moneyDtoSchema,
    remaining: moneyDtoSchema,
    ratio: decimalDtoSchema,
    crossed: z.array(decimalDtoSchema),
  }),
]);

function toBudgetDto(row: Budget): z.infer<typeof budgetOutput> {
  return budgetOutput.parse({
    ...row,
    seconds: row.seconds === null ? null : row.seconds.toString(),
    amount: toMoneyDto(row.amount),
    thresholds: row.thresholds.map((threshold) => decimalToString(threshold)),
  });
}

function notFound(id: string): TRPCError {
  return new TRPCError({
    code: "NOT_FOUND",
    message: `Budget ${id} was not found in this workspace`,
  });
}

/** Project budgets and their burn against tracked time or billed money. */
export const budgetsRouter = router({
  list: permittedProcedure("workspace:read")
    .input(budgetListInput)
    .output(z.array(budgetOutput))
    .query(async ({ ctx, input }) => {
      const rows = await workspaceScope(ctx)
        .repository(BudgetsRepository)
        .list(compact(input ?? {}));
      return rows.map((row) => toBudgetDto(row));
    }),

  get: permittedProcedure("workspace:read")
    .input(idInput)
    .output(budgetOutput)
    .query(async ({ ctx, input }) => {
      const budget = await workspaceScope(ctx).repository(BudgetsRepository).get(input.id);
      if (budget === null) throw notFound(input.id);
      return toBudgetDto(budget);
    }),

  forProject: permittedProcedure("workspace:read")
    .input(budgetForProjectInput)
    .output(budgetOutput)
    .query(async ({ ctx, input }) => {
      const budget = await workspaceScope(ctx)
        .repository(BudgetsRepository)
        .getForProject(input.projectId);
      if (budget === null) throw notFound(input.projectId);
      return toBudgetDto(budget);
    }),

  status: permittedProcedure("workspace:read")
    .input(budgetStatusInput)
    .output(budgetStatusOutput)
    .query(async ({ ctx, input }) => {
      const budget = await workspaceScope(ctx).repository(BudgetsRepository).get(input.id);
      if (budget === null) throw notFound(input.id);

      if (budget.kind === "hours") {
        if (budget.seconds === null || input.consumedSeconds === undefined) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message: "An hours budget needs the consumed seconds",
          });
        }
        const status = budgetStatus({
          budget: { kind: "hours", seconds: budget.seconds },
          consumed: input.consumedSeconds,
          thresholds: budget.thresholds,
        });
        return budgetStatusOutput.parse({
          kind: status.kind,
          budget: status.budget.toString(),
          consumed: status.consumed.toString(),
          remaining: status.remaining.toString(),
          ratio: decimalToString(status.ratio),
          crossed: status.crossed.map((value) => decimalToString(value)),
        });
      }

      if (budget.amount === null || input.consumedAmount === undefined) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "An amount budget needs the consumed amount",
        });
      }
      const status = budgetStatus({
        budget: { kind: "amount", amount: budget.amount },
        consumed: input.consumedAmount,
        thresholds: budget.thresholds,
      });
      return budgetStatusOutput.parse({
        kind: status.kind,
        budget: moneyToJson(status.budget),
        consumed: moneyToJson(status.consumed),
        remaining: moneyToJson(status.remaining),
        ratio: decimalToString(status.ratio),
        crossed: status.crossed.map((value) => decimalToString(value)),
      });
    }),

  upsert: permittedProcedure("projects:manage")
    .input(budgetUpsertInput)
    .output(budgetOutput)
    .mutation(async ({ ctx, input }) => {
      const budget = await workspaceScope(ctx).repository(BudgetsRepository).upsert(compact(input));
      return toBudgetDto(budget);
    }),

  archive: permittedProcedure("projects:manage")
    .input(idInput)
    .output(budgetOutput)
    .mutation(async ({ ctx, input }) => {
      const budget = await workspaceScope(ctx).repository(BudgetsRepository).archive(input.id);
      return toBudgetDto(budget);
    }),

  delete: permittedProcedure("projects:manage")
    .input(idInput)
    .mutation(async ({ ctx, input }) => {
      await workspaceScope(ctx).repository(BudgetsRepository).delete(input.id);
    }),
});
