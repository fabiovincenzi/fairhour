import {
  currencyCodeSchema,
  decimalSchema,
  decimalStringSchema,
  moneyJsonSchema,
} from "@fairhour/money/zod";
import { InvoiceInputJsonSchema } from "@fairhour/tax-core";
import * as z from "zod";

/** A JSON `Money`: `{ "amount": "1234.56", "currency": "EUR" }`, never a number. */
export const moneyDtoSchema = z.object({
  amount: decimalStringSchema,
  currency: currencyCodeSchema,
});

const nullableText = z.string().nullable();
const idSchema = z.uuid();
const isoInstant = z.iso.datetime();
const localDate = z.iso.date();
const pageLimit = z.coerce.number().int().min(1).max(200);
const booleanQuery = z.enum(["true", "false"]).transform((value) => value === "true");

/** The parameters every collection endpoint accepts. */
const listQuerySchema = z.object({
  limit: pageLimit.optional(),
  cursor: z.string().min(1).optional(),
  includeArchived: booleanQuery.optional(),
  query: z.string().optional(),
});

/** `GET /clients` also filters by a free-text query (already in the common schema). */
export const clientListQuerySchema = listQuerySchema;

export const projectListQuerySchema = listQuerySchema.extend({
  clientId: idSchema.optional(),
});

export const taskListQuerySchema = listQuerySchema.extend({
  projectId: idSchema.optional(),
});

export const timeEntryListQuerySchema = z.object({
  limit: pageLimit.optional(),
  cursor: z.string().min(1).optional(),
  includeDeleted: booleanQuery.optional(),
  from: isoInstant.optional(),
  to: isoInstant.optional(),
  userId: z.string().min(1).optional(),
  projectId: idSchema.optional(),
  taskId: idSchema.optional(),
  billable: booleanQuery.optional(),
});

export const idParamsSchema = z.object({ id: idSchema });

const auditDto = {
  createdAt: isoInstant,
  updatedAt: isoInstant,
  createdBy: z.string().nullable(),
  updatedBy: z.string().nullable(),
};

const archiveDto = {
  archivedAt: isoInstant.nullable(),
  archivedBy: z.string().nullable(),
};

const softDeleteDto = {
  deletedAt: isoInstant.nullable(),
  deletedBy: z.string().nullable(),
};

const billingModeSchema = z.enum(["hourly", "fixed", "day-rate"]);
const roundingKindSchema = z.enum(["none", "step"]);
const roundingDirectionSchema = z.enum(["up", "nearest", "down"]);
const roundingScopeSchema = z.enum(["entry", "line"]);
const clientKindSchema = z.enum(["business", "individual", "public-administration"]);
const roundingMinutesSchema = z.union([z.literal(6), z.literal(15), z.literal(30)]);

interface ValueSchemas {
  readonly money: z.ZodType;
  readonly decimal: z.ZodType;
}

const jsonValues: ValueSchemas = {
  money: moneyJsonSchema,
  decimal: decimalSchema,
};

const dtoValues: ValueSchemas = {
  money: moneyDtoSchema,
  decimal: decimalStringSchema,
};

function clientFields({ money, decimal }: ValueSchemas) {
  return {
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
    fixedAmount: money.nullable(),
    hoursPerDay: decimal.nullable(),
    halfDayMaxHours: decimal.nullable(),
    roundingKind: roundingKindSchema,
    roundingMinutes: roundingMinutesSchema.nullable(),
    roundingDirection: roundingDirectionSchema.nullable(),
    roundingScope: roundingScopeSchema,
    paymentTermsDays: z.number().int().min(0),
    notes: nullableText,
  };
}

/** `POST /clients` body; money and decimal fields decode to the domain values the repository wants. */
export const clientCreateSchema = z.object(clientFields(jsonValues)).superRefine((value, ctx) => {
  if (value.billingMode === "fixed" && value.fixedAmount === null) {
    ctx.addIssue({
      code: "custom",
      path: ["fixedAmount"],
      message: "A fixed-price client requires a fixed amount",
    });
  }
  if (value.billingMode === "day-rate") {
    for (const field of ["hoursPerDay", "halfDayMaxHours"] as const) {
      if (value[field] === null) {
        ctx.addIssue({
          code: "custom",
          path: [field],
          message: "A day-rate client requires hours per day and the half-day maximum",
        });
      }
    }
  }
  if (value.roundingKind === "step") {
    if (value.roundingMinutes === null) {
      ctx.addIssue({
        code: "custom",
        path: ["roundingMinutes"],
        message: "Step rounding requires the rounding minutes",
      });
    }
    if (value.roundingDirection === null) {
      ctx.addIssue({
        code: "custom",
        path: ["roundingDirection"],
        message: "Step rounding requires a rounding direction",
      });
    }
  }
});

export const clientPatchSchema = z.object(clientFields(jsonValues)).partial();

/** A client as the REST API returns it: money and decimals stay strings. */
export const clientDtoSchema = z
  .object({
    id: idSchema,
    workspaceId: idSchema,
    ...clientFields(dtoValues),
    ...auditDto,
    ...archiveDto,
  })
  .strict();

function projectFields({ money, decimal }: ValueSchemas) {
  return {
    clientId: idSchema,
    name: z.string().min(1).max(120),
    code: nullableText,
    description: nullableText,
    currency: currencyCodeSchema,
    billingMode: billingModeSchema,
    fixedAmount: money.nullable(),
    hoursPerDay: decimal.nullable(),
    halfDayMaxHours: decimal.nullable(),
    roundingKind: roundingKindSchema,
    roundingMinutes: roundingMinutesSchema.nullable(),
    roundingDirection: roundingDirectionSchema.nullable(),
    roundingScope: roundingScopeSchema,
    isBillable: z.boolean(),
    color: nullableText,
    startsOn: localDate.nullable(),
    endsOn: localDate.nullable(),
  };
}

export const projectCreateSchema = z.object(projectFields(jsonValues)).superRefine((value, ctx) => {
  if (value.billingMode === "fixed" && value.fixedAmount === null) {
    ctx.addIssue({
      code: "custom",
      path: ["fixedAmount"],
      message: "A fixed-price project requires a fixed amount",
    });
  }
  if (value.billingMode === "day-rate") {
    for (const field of ["hoursPerDay", "halfDayMaxHours"] as const) {
      if (value[field] === null) {
        ctx.addIssue({
          code: "custom",
          path: [field],
          message: "A day-rate project requires hours per day and the half-day maximum",
        });
      }
    }
  }
  if (value.roundingKind === "step") {
    if (value.roundingMinutes === null) {
      ctx.addIssue({
        code: "custom",
        path: ["roundingMinutes"],
        message: "Step rounding requires the rounding minutes",
      });
    }
    if (value.roundingDirection === null) {
      ctx.addIssue({
        code: "custom",
        path: ["roundingDirection"],
        message: "Step rounding requires a rounding direction",
      });
    }
  }
  if (value.startsOn !== null && value.endsOn !== null && value.endsOn < value.startsOn) {
    ctx.addIssue({
      code: "custom",
      path: ["endsOn"],
      message: "The end date cannot be before the start date",
    });
  }
});

export const projectPatchSchema = z.object(projectFields(jsonValues)).partial();

export const projectDtoSchema = z
  .object({
    id: idSchema,
    workspaceId: idSchema,
    ...projectFields(dtoValues),
    ...auditDto,
    ...archiveDto,
  })
  .strict();

const positiveSeconds = z
  .string()
  .regex(/^\d+$/, "Expected a whole number of seconds as a string")
  .transform((value) => BigInt(value));

function taskFields({ seconds }: { readonly seconds: z.ZodType }) {
  return {
    projectId: idSchema,
    name: z.string().min(1).max(120),
    description: nullableText,
    estimateSeconds: seconds.nullable(),
    isBillable: z.boolean(),
    position: z.number().int(),
  };
}

export const taskCreateSchema = z.object(taskFields({ seconds: positiveSeconds }));

export const taskPatchSchema = z.object(taskFields({ seconds: positiveSeconds })).partial();

export const taskDtoSchema = z
  .object({
    id: idSchema,
    workspaceId: idSchema,
    ...taskFields({ seconds: decimalStringSchema }),
    ...auditDto,
    ...archiveDto,
  })
  .strict();

const timeEntrySourceSchema = z.enum(["web", "desktop", "api", "import"]);

export const timeEntryCreateSchema = z
  .object({
    projectId: idSchema.nullable(),
    taskId: idSchema.nullable(),
    description: z.string().max(2_000),
    startedAt: isoInstant,
    endedAt: isoInstant.nullable(),
    durationSeconds: positiveSeconds.optional(),
    billable: z.boolean(),
    source: timeEntrySourceSchema.optional(),
  })
  .superRefine((value, ctx) => {
    if (value.taskId !== null && value.projectId === null) {
      ctx.addIssue({
        code: "custom",
        path: ["taskId"],
        message: "A task entry requires a project",
      });
    }
    if (value.endedAt !== null && value.endedAt <= value.startedAt) {
      ctx.addIssue({
        code: "custom",
        path: ["endedAt"],
        message: "An entry must end after it starts",
      });
    }
  });

export const timeEntryPatchSchema = z
  .object({
    projectId: idSchema.nullable(),
    taskId: idSchema.nullable(),
    description: z.string().max(2_000),
    startedAt: isoInstant,
    endedAt: isoInstant.nullable(),
    durationSeconds: positiveSeconds,
    billable: z.boolean(),
    source: timeEntrySourceSchema,
  })
  .partial()
  .superRefine((value, ctx) => {
    if (value.endedAt !== undefined && value.endedAt !== null) {
      if (value.endedAt <= (value.startedAt ?? "")) {
        ctx.addIssue({
          code: "custom",
          path: ["endedAt"],
          message: "An entry must end after it starts",
        });
      }
    }
  });

export const timeEntryDtoSchema = z
  .object({
    id: idSchema,
    workspaceId: idSchema,
    userId: z.string().min(1),
    projectId: idSchema.nullable(),
    taskId: idSchema.nullable(),
    description: z.string(),
    startedAt: isoInstant,
    endedAt: isoInstant.nullable(),
    durationSeconds: decimalStringSchema,
    billable: z.boolean(),
    source: timeEntrySourceSchema,
    ...auditDto,
    ...softDeleteDto,
  })
  .strict();

export const timeReportEntrySchema = z
  .object({
    start: isoInstant,
    end: isoInstant.nullable(),
  })
  .loose();

export const timeReportBodySchema = z.object({
  timeZone: z.string().min(1),
  period: z.enum(["day", "week", "month"]),
  now: isoInstant.optional(),
  splitAtMidnight: z.boolean().optional(),
  entries: z.array(timeReportEntrySchema),
});

const entrySliceDtoSchema = z.object({
  date: z.string(),
  start: isoInstant,
  end: isoInstant,
  seconds: decimalStringSchema,
  entry: z.record(z.string(), z.unknown()),
});

export const timeReportDtoSchema = z.object({
  groups: z.array(
    z.object({
      key: z.string(),
      period: z.enum(["day", "week", "month"]),
      from: z.string(),
      to: z.string(),
      seconds: decimalStringSchema,
      slices: z.array(entrySliceDtoSchema),
    }),
  ),
});

export const invoiceComputeBodySchema = z.object({
  packId: z.string().min(1),
  config: z.record(z.string(), z.unknown()).optional(),
  input: InvoiceInputJsonSchema,
});

export const invoiceComputationDtoSchema = z.object({
  computation: z.record(z.string(), z.unknown()),
});

export const problemIssueDtoSchema = z.object({
  pointer: z.string(),
  code: z.string(),
  detail: z.string(),
});

export const problemDtoSchema = z.object({
  type: z.string(),
  title: z.string(),
  status: z.number().int(),
  detail: z.string().optional(),
  instance: z.string().optional(),
  errors: z.array(problemIssueDtoSchema).optional(),
});

/** Wrap one resource schema in the `{ items, nextCursor }` collection envelope. */
export function pageSchema<T extends z.ZodType>(item: T) {
  return z.object({ items: z.array(item), nextCursor: z.string().nullable() });
}
