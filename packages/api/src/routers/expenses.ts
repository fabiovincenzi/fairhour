import { ExpensesRepository, type Expense } from "@fairhour/db";
import { decimalToString } from "@fairhour/money";
import { decimalSchema, moneyJsonSchema, priceJsonSchema } from "@fairhour/money/zod";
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
  pageOutput,
  toMoneyDto,
  toPriceDto,
  workspaceScope,
} from "./shared";

const expenseKindSchema = z.enum(["expense", "reimbursement", "goods", "mileage"]);
const expenseUnitSchema = z.enum(["item", "km"]);

const expenseFields = {
  clientId: z.uuid().nullable(),
  projectId: z.uuid().nullable(),
  taskId: z.uuid().nullable(),
  kind: expenseKindSchema,
  spentOn: z.iso.date(),
  description: z.string().min(1).max(1000),
  quantity: decimalSchema,
  unit: expenseUnitSchema,
  unitPrice: priceJsonSchema,
  amount: moneyJsonSchema,
  billable: z.boolean(),
  notes: z.string().nullable(),
};

/** Input of `expenses.list`: the client, project, date and kind filters plus cursor pagination. */
export const expenseListInput = z
  .object({
    ...listInputFields,
    clientId: z.uuid().optional(),
    projectId: z.uuid().optional(),
    from: z.iso.date().optional(),
    to: z.iso.date().optional(),
    kind: expenseKindSchema.optional(),
  })
  .strict()
  .optional();

/** Input of `expenses.create`; money, prices and decimals arrive as their JSON forms. */
export const expenseCreateInput = z.object(expenseFields).strict();

const expensePatchFields = z.object(expenseFields).strict().partial();

/** Input of `expenses.update`: the row id plus the fields to change. */
export const expenseUpdateInput = z
  .object({ id: z.uuid() })
  .extend(expensePatchFields.shape)
  .strict();

/** An expense as the API returns it: money, prices and decimals are exact strings. */
export const expenseOutput = z.object({
  id: z.uuid(),
  workspaceId: z.uuid(),
  clientId: z.uuid().nullable(),
  projectId: z.uuid().nullable(),
  taskId: z.uuid().nullable(),
  kind: expenseKindSchema,
  spentOn: z.iso.date(),
  description: z.string(),
  quantity: decimalDtoSchema,
  unit: expenseUnitSchema,
  unitPrice: moneyDtoSchema,
  amount: moneyDtoSchema,
  billable: z.boolean(),
  notes: z.string().nullable(),
  ...auditDtoFields,
  ...archiveDtoFields,
});

function toExpenseDto(row: Expense): z.infer<typeof expenseOutput> {
  return expenseOutput.parse({
    ...row,
    quantity: decimalToString(row.quantity),
    unitPrice: toPriceDto(row.unitPrice),
    amount: toMoneyDto(row.amount),
  });
}

function notFound(id: string): TRPCError {
  return new TRPCError({
    code: "NOT_FOUND",
    message: `Expense ${id} was not found in this workspace`,
  });
}

/** Expenses, reimbursements, goods and mileage lines for the selected workspace. */
export const expensesRouter = router({
  list: permittedProcedure("workspace:read")
    .input(expenseListInput)
    .output(pageOutput(expenseOutput))
    .query(async ({ ctx, input }) => {
      const page = await workspaceScope(ctx)
        .repository(ExpensesRepository)
        .list(compact(input ?? {}));
      return { items: page.items.map((row) => toExpenseDto(row)), nextCursor: page.nextCursor };
    }),

  get: permittedProcedure("workspace:read")
    .input(idInput)
    .output(expenseOutput)
    .query(async ({ ctx, input }) => {
      const expense = await workspaceScope(ctx).repository(ExpensesRepository).get(input.id);
      if (expense === null) throw notFound(input.id);
      return toExpenseDto(expense);
    }),

  create: permittedProcedure("time:track")
    .input(expenseCreateInput)
    .output(expenseOutput)
    .mutation(async ({ ctx, input }) => {
      const expense = await workspaceScope(ctx).repository(ExpensesRepository).create(input);
      return toExpenseDto(expense);
    }),

  update: permittedProcedure("time:track")
    .input(expenseUpdateInput)
    .output(expenseOutput)
    .mutation(async ({ ctx, input }) => {
      const { id, ...patch } = input;
      const expense = await workspaceScope(ctx)
        .repository(ExpensesRepository)
        .update(id, compact(patch));
      return toExpenseDto(expense);
    }),

  archive: permittedProcedure("projects:manage")
    .input(idInput)
    .output(expenseOutput)
    .mutation(async ({ ctx, input }) => {
      const expense = await workspaceScope(ctx).repository(ExpensesRepository).archive(input.id);
      return toExpenseDto(expense);
    }),

  restore: permittedProcedure("projects:manage")
    .input(idInput)
    .output(expenseOutput)
    .mutation(async ({ ctx, input }) => {
      const expense = await workspaceScope(ctx).repository(ExpensesRepository).restore(input.id);
      return toExpenseDto(expense);
    }),

  delete: permittedProcedure("projects:manage")
    .input(idInput)
    .mutation(async ({ ctx, input }) => {
      await workspaceScope(ctx).repository(ExpensesRepository).delete(input.id);
    }),
});
