import {
  currencyCodeSchema,
  decimalSchema,
  decimalStringSchema,
  moneyJsonSchema,
} from "@fairhour/money/zod";
import { z } from "zod";

const nullableText = z.string().nullable();

const clientKindSchema = z.enum(["business", "individual", "public-administration"]);
const billingModeSchema = z.enum(["hourly", "fixed", "day-rate"]);
const roundingKindSchema = z.enum(["none", "step"]);
const roundingDirectionSchema = z.enum(["up", "nearest", "down"]);
const roundingScopeSchema = z.enum(["entry", "line"]);

const moneyDtoSchema = z
  .object({ amount: decimalStringSchema, currency: currencyCodeSchema })
  .strict();
const decimalDtoSchema = decimalStringSchema;

const auditDtoFields = {
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  createdBy: z.string().nullable(),
  updatedBy: z.string().nullable(),
};

const archiveDtoFields = {
  archivedAt: z.iso.datetime().nullable(),
  archivedBy: z.string().nullable(),
};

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
