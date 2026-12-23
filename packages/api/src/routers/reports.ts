import {
  ReportsRepository,
  UserProfiles,
  reportGroupBySchema,
  type ReportBudgetBurnQuery,
  type ReportGroup,
  type ReportGroupBy,
  type ReportQuery,
  type EffectiveRate,
  type BudgetBurn,
} from "@fairhour/db";
import { decimalToString, moneyToJson } from "@fairhour/money";
import { currencyCodeSchema } from "@fairhour/money/zod";
import { z } from "zod";
import type { Context } from "../context";
import { permittedProcedure } from "../permissions";
import { router } from "../trpc";
import { budgetStatusOutput } from "./budgets";
import { compact, decimalDtoSchema, moneyDtoSchema, toMoneyDto, workspaceScope } from "./shared";

const integerString = z.string().regex(/^-?\d+$/, "Expected a whole number");

const reportFilterFields = {
  from: z.iso.date(),
  to: z.iso.date(),
  clientId: z.uuid().optional(),
  projectId: z.uuid().optional(),
  taskId: z.uuid().optional(),
  tagIds: z.array(z.uuid()).max(200).optional(),
  userId: z.string().min(1).optional(),
  billable: z.boolean().optional(),
};

function checkRange(
  value: { readonly from: string; readonly to: string },
  ctx: z.RefinementCtx,
): void {
  if (value.from > value.to) {
    ctx.addIssue({ code: "custom", path: ["from"], message: "from must not be after to" });
  }
}

/** Input of `reports.effectiveRate` and of the fixed-dimension report procedures. */
export const reportFilterInput = z.object(reportFilterFields).strict().superRefine(checkRange);

/** Input of `reports.query`: the local date range, grouping and filters. */
export const reportQueryInput = z
  .object({ ...reportFilterFields, groupBy: reportGroupBySchema })
  .strict()
  .superRefine(checkRange);

/** Input of `reports.budgetBurn`: the period and optional project filter. */
export const reportBudgetBurnInput = z
  .object({
    from: z.iso.date(),
    to: z.iso.date(),
    projectId: z.uuid().optional(),
  })
  .strict()
  .superRefine(checkRange);

/** One group of a report as the API returns it: seconds as strings, amounts exact per currency. */
export const reportGroupOutput = z.object({
  key: z.string(),
  label: z.string().nullable(),
  seconds: integerString,
  billableSeconds: integerString,
  amounts: z.array(moneyDtoSchema),
});

/** Effective hourly rate per currency. */
export const effectiveRateOutput = z.object({
  currency: currencyCodeSchema,
  seconds: integerString,
  amount: moneyDtoSchema,
  rate: moneyDtoSchema.nullable(),
});

/** A budget and its burn during the report period. */
export const budgetBurnOutput = z.object({
  budgetId: z.uuid(),
  projectId: z.uuid(),
  kind: z.enum(["hours", "amount"]),
  thresholds: z.array(decimalDtoSchema),
  budgetSeconds: integerString.nullable(),
  budgetAmount: moneyDtoSchema.nullable(),
  consumedSeconds: integerString,
  consumedAmount: moneyDtoSchema.nullable(),
  otherAmounts: z.array(moneyDtoSchema),
  remainingSeconds: integerString.nullable(),
  remainingAmount: moneyDtoSchema.nullable(),
  ratio: decimalDtoSchema,
  crossed: z.array(decimalDtoSchema),
  status: budgetStatusOutput,
});

function toReportGroupDto(row: ReportGroup): z.infer<typeof reportGroupOutput> {
  return reportGroupOutput.parse({
    key: row.key,
    label: row.label,
    seconds: row.seconds.toString(),
    billableSeconds: row.billableSeconds.toString(),
    amounts: row.amounts.map((amount) => moneyToJson(amount)),
  });
}

function toEffectiveRateDto(row: EffectiveRate): z.infer<typeof effectiveRateOutput> {
  return effectiveRateOutput.parse({
    currency: row.currency,
    seconds: row.seconds.toString(),
    amount: toMoneyDto(row.amount),
    rate: toMoneyDto(row.rate),
  });
}

function toBudgetBurnDto(row: BudgetBurn): z.infer<typeof budgetBurnOutput> {
  const status =
    row.status.kind === "hours"
      ? {
          kind: "hours" as const,
          budget: row.status.budget.toString(),
          consumed: row.status.consumed.toString(),
          remaining: row.status.remaining.toString(),
          ratio: decimalToString(row.status.ratio),
          crossed: row.status.crossed.map((value) => decimalToString(value)),
        }
      : {
          kind: "amount" as const,
          budget: moneyToJson(row.status.budget),
          consumed: moneyToJson(row.status.consumed),
          remaining: moneyToJson(row.status.remaining),
          ratio: decimalToString(row.status.ratio),
          crossed: row.status.crossed.map((value) => decimalToString(value)),
        };
  return budgetBurnOutput.parse({
    budgetId: row.budgetId,
    projectId: row.projectId,
    kind: row.kind,
    thresholds: row.thresholds.map((value) => decimalToString(value)),
    budgetSeconds: row.budgetSeconds === null ? null : row.budgetSeconds.toString(),
    budgetAmount: toMoneyDto(row.budgetAmount),
    consumedSeconds: row.consumedSeconds.toString(),
    consumedAmount: toMoneyDto(row.consumedAmount),
    otherAmounts: row.otherAmounts.map((amount) => moneyToJson(amount)),
    remainingSeconds: row.remainingSeconds === null ? null : row.remainingSeconds.toString(),
    remainingAmount: toMoneyDto(row.remainingAmount),
    ratio: decimalToString(row.ratio),
    crossed: row.crossed.map((value) => decimalToString(value)),
    status,
  });
}

type ReportContext = Pick<Context, "db" | "workspace"> & {
  readonly session: NonNullable<Context["session"]>;
  readonly workspace: NonNullable<Context["workspace"]>;
};

async function timeZoneFor(ctx: ReportContext): Promise<string> {
  const profile = await new UserProfiles(ctx.db).get(ctx.session.userId);
  return profile.timeZone;
}

async function queryReport(
  ctx: ReportContext,
  input: z.infer<typeof reportFilterInput>,
  groupBy: ReportGroupBy,
): Promise<readonly ReportGroup[]> {
  const timeZone = await timeZoneFor(ctx);
  const query: ReportQuery = compact({ ...input, timeZone, groupBy });
  return workspaceScope(ctx).repository(ReportsRepository).aggregate(query);
}

function groupProcedure(groupBy: ReportGroupBy) {
  return permittedProcedure("reports:read")
    .input(reportFilterInput)
    .output(z.array(reportGroupOutput))
    .query(async ({ ctx, input }) => {
      const rows = await queryReport(ctx, input, groupBy);
      return rows.map((row) => toReportGroupDto(row));
    });
}

/** Report aggregations: grouped hours and billable amounts, effective rate and budget burn. */
export const reportsRouter = router({
  query: permittedProcedure("reports:read")
    .input(reportQueryInput)
    .output(z.array(reportGroupOutput))
    .query(async ({ ctx, input }) => {
      const timeZone = await timeZoneFor(ctx);
      const query: ReportQuery = compact({ ...input, timeZone });
      const rows = await workspaceScope(ctx).repository(ReportsRepository).aggregate(query);
      return rows.map((row) => toReportGroupDto(row));
    }),

  byDay: groupProcedure("day"),
  byWeek: groupProcedure("week"),
  byMonth: groupProcedure("month"),
  byClient: groupProcedure("client"),
  byProject: groupProcedure("project"),
  byTask: groupProcedure("task"),
  byTag: groupProcedure("tag"),
  byMember: groupProcedure("member"),

  effectiveRate: permittedProcedure("reports:read")
    .input(reportFilterInput)
    .output(z.array(effectiveRateOutput))
    .query(async ({ ctx, input }) => {
      const timeZone = await timeZoneFor(ctx);
      const rows = await workspaceScope(ctx)
        .repository(ReportsRepository)
        .effectiveRate(compact({ ...input, timeZone }));
      return rows.map((row) => toEffectiveRateDto(row));
    }),

  budgetBurn: permittedProcedure("reports:read")
    .input(reportBudgetBurnInput)
    .output(z.array(budgetBurnOutput))
    .query(async ({ ctx, input }) => {
      const timeZone = await timeZoneFor(ctx);
      const query: ReportBudgetBurnQuery = compact({ ...input, timeZone });
      const rows = await workspaceScope(ctx).repository(ReportsRepository).budgetBurn(query);
      return rows.map((row) => toBudgetBurnDto(row));
    }),
});
