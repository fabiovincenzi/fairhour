import {
  billingModeSchema,
  ProjectsRepository,
  roundingDirectionSchema,
  roundingKindSchema,
  roundingScopeSchema,
  type Project,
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

const projectFields = {
  clientId: z.uuid(),
  name: z.string().min(1).max(120),
  code: nullableText,
  description: nullableText,
  currency: currencyCodeSchema,
  billingMode: billingModeSchema,
  fixedAmount: moneyJsonSchema.nullable(),
  hoursPerDay: decimalSchema.nullable(),
  halfDayMaxHours: decimalSchema.nullable(),
  roundingKind: roundingKindSchema,
  roundingMinutes: z.union([z.literal(6), z.literal(15), z.literal(30)]).nullable(),
  roundingDirection: roundingDirectionSchema.nullable(),
  roundingScope: roundingScopeSchema,
  isBillable: z.boolean(),
  color: nullableText,
  startsOn: z.iso.date().nullable(),
  endsOn: z.iso.date().nullable(),
};

/** Input of `projects.list`: the client and archive filters, search and cursor pagination. */
export const projectListInput = z
  .object({ ...listInputFields, clientId: z.uuid().optional(), query: z.string().optional() })
  .strict()
  .optional();

/** Input of `projects.create`; money and decimals arrive as their JSON forms. */
export const projectCreateInput = z
  .object(projectFields)
  .strict()
  .superRefine((value, ctx) => {
    if (value.billingMode === "fixed" && value.fixedAmount === null) {
      ctx.addIssue({
        code: "custom",
        message: "A fixed-price project requires a fixed amount",
        path: ["fixedAmount"],
      });
    }
    if (value.billingMode === "day-rate") {
      if (value.hoursPerDay === null) {
        ctx.addIssue({
          code: "custom",
          message: "A day-rate project requires hours per day",
          path: ["hoursPerDay"],
        });
      }
      if (value.halfDayMaxHours === null) {
        ctx.addIssue({
          code: "custom",
          message: "A day-rate project requires the half-day maximum hours",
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
    if (value.startsOn !== null && value.endsOn !== null && value.endsOn < value.startsOn) {
      ctx.addIssue({
        code: "custom",
        message: "The end date cannot be before the start date",
        path: ["endsOn"],
      });
    }
  });

const projectPatchFields = z.object(projectFields).strict().partial();

/** Input of `projects.update`: the row id plus the fields to change. */
export const projectUpdateInput = z
  .object({ id: z.uuid() })
  .extend(projectPatchFields.shape)
  .strict();

/** A project as the API returns it: `Money` and `Decimal` are encoded as JSON strings. */
export const projectOutput = z.object({
  id: z.uuid(),
  workspaceId: z.uuid(),
  ...projectFields,
  fixedAmount: moneyDtoSchema.nullable(),
  hoursPerDay: decimalDtoSchema.nullable(),
  halfDayMaxHours: decimalDtoSchema.nullable(),
  ...auditDtoFields,
  ...archiveDtoFields,
});

function toProjectDto(row: Project): z.infer<typeof projectOutput> {
  return projectOutput.parse({
    ...row,
    currency: assertCurrencyCode(row.currency),
    fixedAmount: toMoneyDto(row.fixedAmount),
    hoursPerDay: toDecimalDto(row.hoursPerDay),
    halfDayMaxHours: toDecimalDto(row.halfDayMaxHours),
  });
}

/** Project CRUD, archived listing and archival for the selected workspace. */
export const projectsRouter = router({
  list: permittedProcedure("workspace:read")
    .input(projectListInput)
    .output(pageOutput(projectOutput))
    .query(async ({ ctx, input }) => {
      const page = await workspaceScope(ctx)
        .repository(ProjectsRepository)
        .list(compact(input ?? {}));
      return { items: page.items.map((row) => toProjectDto(row)), nextCursor: page.nextCursor };
    }),

  get: permittedProcedure("workspace:read")
    .input(idInput)
    .output(projectOutput)
    .query(async ({ ctx, input }) => {
      const project = await workspaceScope(ctx).repository(ProjectsRepository).get(input.id);
      if (project === null) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: `Project ${input.id} was not found in this workspace`,
        });
      }
      return toProjectDto(project);
    }),

  create: permittedProcedure("projects:manage")
    .input(projectCreateInput)
    .output(projectOutput)
    .mutation(async ({ ctx, input }) => {
      const project = await workspaceScope(ctx).repository(ProjectsRepository).create(input);
      return toProjectDto(project);
    }),

  update: permittedProcedure("projects:manage")
    .input(projectUpdateInput)
    .output(projectOutput)
    .mutation(async ({ ctx, input }) => {
      const { id, ...patch } = input;
      const project = await workspaceScope(ctx)
        .repository(ProjectsRepository)
        .update(id, compact(patch));
      return toProjectDto(project);
    }),

  archive: permittedProcedure("projects:manage")
    .input(idInput)
    .output(projectOutput)
    .mutation(async ({ ctx, input }) => {
      const project = await workspaceScope(ctx).repository(ProjectsRepository).archive(input.id);
      return toProjectDto(project);
    }),

  restore: permittedProcedure("projects:manage")
    .input(idInput)
    .output(projectOutput)
    .mutation(async ({ ctx, input }) => {
      const project = await workspaceScope(ctx).repository(ProjectsRepository).restore(input.id);
      return toProjectDto(project);
    }),

  delete: permittedProcedure("projects:manage")
    .input(idInput)
    .mutation(async ({ ctx, input }) => {
      await workspaceScope(ctx).repository(ProjectsRepository).delete(input.id);
    }),
});
