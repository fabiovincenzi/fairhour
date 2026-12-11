import {
  billingModeSchema,
  clientKindSchema,
  ClientsRepository,
  roundingDirectionSchema,
  roundingKindSchema,
  roundingScopeSchema,
  type Client,
} from "@fairhour/db";
import { assertCurrencyCode } from "@fairhour/money";
import { currencyCodeSchema, decimalSchema, moneyJsonSchema } from "@fairhour/money/zod";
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
  toDecimalDto,
  toMoneyDto,
  workspaceScope,
} from "./catalog";

const nullableText = z.string().nullable();

const clientFields = {
  name: z.string().min(1).max(120),
  legalName: nullableText,
  kind: clientKindSchema,
  country: z.string().regex(/^[A-Z]{2}$/, "Expected an upper-case ISO 3166-1 country code"),
  vatId: nullableText,
  taxCode: nullableText,
  email: nullableText,
  phone: nullableText,
  addressLine1: nullableText,
  addressLine2: nullableText,
  postalCode: nullableText,
  city: nullableText,
  province: nullableText,
  pec: nullableText,
  sdiCode: nullableText,
  isWithholdingAgent: z.boolean(),
  currency: currencyCodeSchema,
  billingMode: billingModeSchema,
  fixedAmount: moneyJsonSchema.nullable(),
  hoursPerDay: decimalSchema.nullable(),
  halfDayMaxHours: decimalSchema.nullable(),
  roundingKind: roundingKindSchema,
  roundingMinutes: z.union([z.literal(6), z.literal(15), z.literal(30)]).nullable(),
  roundingDirection: roundingDirectionSchema.nullable(),
  roundingScope: roundingScopeSchema,
  paymentTermsDays: z.number().int().min(0),
  notes: nullableText,
};

/** Input of `clients.list`: the archive filter, search and cursor pagination. */
export const clientListInput = z
  .object({ ...listInputFields, query: z.string().optional() })
  .strict()
  .optional();

/** Input of `clients.create`; money and decimals arrive as their JSON forms. */
export const clientCreateInput = z
  .object(clientFields)
  .strict()
  .superRefine((value, ctx) => {
    if (value.billingMode === "fixed" && value.fixedAmount === null) {
      ctx.addIssue({
        code: "custom",
        message: "A fixed-price client requires a fixed amount",
        path: ["fixedAmount"],
      });
    }
    if (value.billingMode === "day-rate") {
      if (value.hoursPerDay === null) {
        ctx.addIssue({
          code: "custom",
          message: "A day-rate client requires hours per day",
          path: ["hoursPerDay"],
        });
      }
      if (value.halfDayMaxHours === null) {
        ctx.addIssue({
          code: "custom",
          message: "A day-rate client requires the half-day maximum hours",
          path: ["halfDayMaxHours"],
        });
      }
    }
    if (value.roundingKind === "step") {
      if (value.roundingMinutes === null) {
        ctx.addIssue({
          code: "custom",
          message: "Step rounding requires the rounding minutes",
          path: ["roundingMinutes"],
        });
      }
      if (value.roundingDirection === null) {
        ctx.addIssue({
          code: "custom",
          message: "Step rounding requires a rounding direction",
          path: ["roundingDirection"],
        });
      }
    }
  });

const clientPatchFields = z.object(clientFields).strict().partial();

/** Input of `clients.update`: the row id plus the fields to change. */
export const clientUpdateInput = z
  .object({ id: z.uuid() })
  .extend(clientPatchFields.shape)
  .strict();

/** A client as the API returns it: `Money` and `Decimal` are encoded as JSON strings. */
export const clientOutput = z.object({
  id: z.uuid(),
  workspaceId: z.uuid(),
  ...clientFields,
  fixedAmount: moneyDtoSchema.nullable(),
  hoursPerDay: decimalDtoSchema.nullable(),
  halfDayMaxHours: decimalDtoSchema.nullable(),
  ...auditDtoFields,
  ...archiveDtoFields,
});

function toClientDto(row: Client): z.infer<typeof clientOutput> {
  return clientOutput.parse({
    ...row,
    currency: assertCurrencyCode(row.currency),
    fixedAmount: toMoneyDto(row.fixedAmount),
    hoursPerDay: toDecimalDto(row.hoursPerDay),
    halfDayMaxHours: toDecimalDto(row.halfDayMaxHours),
  });
}

/** Client CRUD, archived listing and archival for the selected workspace. */
export const clientsRouter = router({
  list: permittedProcedure("workspace:read")
    .input(clientListInput)
    .output(pageOutput(clientOutput))
    .query(async ({ ctx, input }) => {
      const page = await workspaceScope(ctx)
        .repository(ClientsRepository)
        .list(compact(input ?? {}));
      return { items: page.items.map((row) => toClientDto(row)), nextCursor: page.nextCursor };
    }),

  get: permittedProcedure("workspace:read")
    .input(idInput)
    .output(clientOutput)
    .query(async ({ ctx, input }) => {
      const client = await workspaceScope(ctx).repository(ClientsRepository).get(input.id);
      if (client === null) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: `Client ${input.id} was not found in this workspace`,
        });
      }
      return toClientDto(client);
    }),

  create: permittedProcedure("projects:manage")
    .input(clientCreateInput)
    .output(clientOutput)
    .mutation(async ({ ctx, input }) => {
      const client = await workspaceScope(ctx).repository(ClientsRepository).create(input);
      return toClientDto(client);
    }),

  update: permittedProcedure("projects:manage")
    .input(clientUpdateInput)
    .output(clientOutput)
    .mutation(async ({ ctx, input }) => {
      const { id, ...patch } = input;
      const client = await workspaceScope(ctx)
        .repository(ClientsRepository)
        .update(id, compact(patch));
      return toClientDto(client);
    }),

  archive: permittedProcedure("projects:manage")
    .input(idInput)
    .output(clientOutput)
    .mutation(async ({ ctx, input }) => {
      const client = await workspaceScope(ctx).repository(ClientsRepository).archive(input.id);
      return toClientDto(client);
    }),

  restore: permittedProcedure("projects:manage")
    .input(idInput)
    .output(clientOutput)
    .mutation(async ({ ctx, input }) => {
      const client = await workspaceScope(ctx).repository(ClientsRepository).restore(input.id);
      return toClientDto(client);
    }),

  delete: permittedProcedure("projects:manage")
    .input(idInput)
    .mutation(async ({ ctx, input }) => {
      await workspaceScope(ctx).repository(ClientsRepository).delete(input.id);
    }),
});
