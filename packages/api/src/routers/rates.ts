import type { ResolvedRate } from "@fairhour/core";
import { RatesRepository, rateScopeSchema, rateUnitSchema, type Rate } from "@fairhour/db";
import { decimalToString } from "@fairhour/money";
import { currencyCodeSchema, decimalSchema } from "@fairhour/money/zod";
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
  toPriceDto,
  workspaceScope,
} from "./shared";

/** Input of `rates.list`: the level, archive filter and cursor pagination. */
export const rateListInput = z
  .object({ ...listInputFields, scope: rateScopeSchema.optional() })
  .strict()
  .optional();

const rateTargetFields = {
  clientId: z.uuid().nullable().optional(),
  projectId: z.uuid().nullable().optional(),
  taskId: z.uuid().nullable().optional(),
};

/** Input of `rates.set`: the level, its target, the unit and the exact amount. */
export const rateSetInput = z
  .object({
    scope: rateScopeSchema,
    ...rateTargetFields,
    unit: rateUnitSchema,
    amount: decimalSchema,
    currency: currencyCodeSchema,
  })
  .strict()
  .superRefine((input, ctx) => {
    const targets = [input.clientId, input.projectId, input.taskId].filter(
      (value) => value !== null && value !== undefined,
    );
    if (input.scope === "workspace" && targets.length !== 0) {
      ctx.addIssue({ code: "custom", message: "A workspace rate has no target" });
    }
    if (input.scope === "client" && input.clientId == null) {
      ctx.addIssue({ code: "custom", path: ["clientId"], message: "A client rate needs a client" });
    }
    if (input.scope === "project" && input.projectId == null) {
      ctx.addIssue({
        code: "custom",
        path: ["projectId"],
        message: "A project rate needs a project",
      });
    }
    if (input.scope === "task" && input.taskId == null) {
      ctx.addIssue({ code: "custom", path: ["taskId"], message: "A task rate needs a task" });
    }
  });

/** Input of `rates.resolve`: the client and optional project/task to resolve for. */
export const rateResolveInput = z
  .object({
    clientId: z.uuid(),
    projectId: z.uuid().nullable().optional(),
    taskId: z.uuid().nullable().optional(),
    unit: rateUnitSchema,
    currency: currencyCodeSchema.optional(),
    exchangeRates: z
      .array(z.object({ from: currencyCodeSchema, rate: decimalSchema }).strict())
      .optional(),
  })
  .strict();

/** A rate as the API returns it: the amount is an exact decimal string. */
export const rateOutput = z.object({
  id: z.uuid(),
  workspaceId: z.uuid(),
  scope: rateScopeSchema,
  ...rateTargetFields,
  unit: rateUnitSchema,
  amount: decimalDtoSchema,
  currency: currencyCodeSchema,
  ...auditDtoFields,
  ...archiveDtoFields,
});

/** A resolved rate, with the level it was inherited from. */
export const resolvedRateOutput = z.object({
  rate: moneyDtoSchema,
  unit: rateUnitSchema,
  source: z.enum(["task", "project", "client", "workspace"]),
  converted: z.object({ from: moneyDtoSchema, exchangeRate: decimalDtoSchema }).strict().optional(),
});

function toRateDto(row: Rate): z.infer<typeof rateOutput> {
  return rateOutput.parse({ ...row, amount: decimalToString(row.amount) });
}

function toResolvedRateDto(resolved: ResolvedRate): z.infer<typeof resolvedRateOutput> {
  return resolvedRateOutput.parse({
    rate: toPriceDto(resolved.rate),
    unit: resolved.unit,
    source: resolved.source,
    ...(resolved.converted === undefined
      ? {}
      : {
          converted: {
            from: toPriceDto(resolved.converted.from),
            exchangeRate: decimalToString(resolved.converted.exchangeRate),
          },
        }),
  });
}

/** Rates at every level, plus resolution with the level the winning rate comes from. */
export const ratesRouter = router({
  list: permittedProcedure("workspace:read")
    .input(rateListInput)
    .output(z.array(rateOutput))
    .query(async ({ ctx, input }) => {
      const rows = await workspaceScope(ctx)
        .repository(RatesRepository)
        .list(compact(input ?? {}));
      return rows.map((row) => toRateDto(row));
    }),

  get: permittedProcedure("workspace:read")
    .input(idInput)
    .output(rateOutput)
    .query(async ({ ctx, input }) => {
      const rate = await workspaceScope(ctx).repository(RatesRepository).get(input.id);
      if (rate === null) throw notFound(input.id);
      return toRateDto(rate);
    }),

  resolve: permittedProcedure("workspace:read")
    .input(rateResolveInput)
    .output(resolvedRateOutput)
    .query(async ({ ctx, input }) => {
      const resolved = await workspaceScope(ctx)
        .repository(RatesRepository)
        .resolve(compact(input));
      return toResolvedRateDto(resolved);
    }),

  set: permittedProcedure("projects:manage")
    .input(rateSetInput)
    .output(rateOutput)
    .mutation(async ({ ctx, input }) => {
      const rate = await workspaceScope(ctx).repository(RatesRepository).set(compact(input));
      return toRateDto(rate);
    }),

  archive: permittedProcedure("projects:manage")
    .input(idInput)
    .output(rateOutput)
    .mutation(async ({ ctx, input }) => {
      const rate = await workspaceScope(ctx).repository(RatesRepository).archive(input.id);
      return toRateDto(rate);
    }),

  delete: permittedProcedure("projects:manage")
    .input(idInput)
    .mutation(async ({ ctx, input }) => {
      await workspaceScope(ctx).repository(RatesRepository).delete(input.id);
    }),
});

function notFound(id: string): TRPCError {
  return new TRPCError({
    code: "NOT_FOUND",
    message: `Rate ${id} was not found in this workspace`,
  });
}
