import { TaxProfilesRepository, type JsonObject, type TaxProfile } from "@fairhour/db";
import { isJsonValue } from "@fairhour/tax-core";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { permittedProcedure } from "../permissions";
import { taxPackRegistry } from "../tax-packs";
import { router } from "../trpc";
import { archiveDtoFields, auditDtoFields, compact, workspaceScope } from "./shared";

const packIdSchema = z
  .string()
  .regex(/^[a-z][a-z0-9-]{1,31}$/, 'Expected a pack id such as "it" or "generic"');
const countrySchema = z
  .string()
  .regex(/^[A-Z]{2}$/, "Expected an upper-case ISO 3166-1 country code");
const nameSchema = z.string().min(1).max(120);
const jsonObjectSchema = z.custom<JsonObject>(
  (value) =>
    typeof value === "object" && value !== null && !Array.isArray(value) && isJsonValue(value),
  { error: "Expected a JSON object" },
);

/** Input of `taxProfiles.get`: a profile id, or omitted for the workspace's default profile. */
export const taxProfileGetInput = z.object({ id: z.uuid().optional() }).strict().optional();

/** Input of `taxProfiles.update`: the row id plus the fields to change. */
export const taxProfileUpdateInput = z
  .object({
    id: z.uuid(),
    name: nameSchema.optional(),
    packId: packIdSchema.optional(),
    country: countrySchema.optional(),
    config: jsonObjectSchema.optional(),
    isDefault: z.boolean().optional(),
  })
  .strict();

/** A tax profile as the API returns it: the config is the validated pack JSON object. */
export const taxProfileOutput = z.object({
  id: z.uuid(),
  workspaceId: z.uuid(),
  name: nameSchema,
  packId: packIdSchema,
  country: countrySchema,
  config: jsonObjectSchema,
  isDefault: z.boolean(),
  ...auditDtoFields,
  ...archiveDtoFields,
});

function toTaxProfileDto(row: TaxProfile): z.infer<typeof taxProfileOutput> {
  return taxProfileOutput.parse(row);
}

function notFound(id: string): TRPCError {
  return new TRPCError({
    code: "NOT_FOUND",
    message: `Tax profile ${id} was not found in this workspace`,
  });
}

/** Workspace tax profiles: reading the default (or one profile) and updating its configuration. */
export const taxProfilesRouter = router({
  get: permittedProcedure("workspace:read")
    .input(taxProfileGetInput)
    .output(taxProfileOutput)
    .query(async ({ ctx, input }) => {
      const repository = workspaceScope(ctx).repository(TaxProfilesRepository);
      const profile =
        input?.id === undefined ? await repository.getDefault() : await repository.get(input.id);
      if (profile === null) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message:
            input?.id === undefined
              ? "No default tax profile was found in this workspace"
              : `Tax profile ${input.id} was not found in this workspace`,
        });
      }
      return toTaxProfileDto(profile);
    }),

  update: permittedProcedure("billing:manage")
    .input(taxProfileUpdateInput)
    .output(taxProfileOutput)
    .mutation(async ({ ctx, input }) => {
      const scope = workspaceScope(ctx);
      const repository = scope.repository(TaxProfilesRepository);
      const existing = await repository.get(input.id);
      if (existing === null) throw notFound(input.id);

      const { id, ...fields } = input;
      let config = fields.config;
      if (fields.packId !== undefined || fields.config !== undefined) {
        const packId = fields.packId ?? existing.packId;
        const pack = taxPackRegistry.get(packId);
        if (pack === undefined) {
          throw new TRPCError({
            code: "NOT_FOUND",
            message: `Unknown tax pack "${packId}"`,
          });
        }
        const parsed = pack.configSchema.safeParse(fields.config ?? existing.config);
        if (!parsed.success) throw parsed.error;
        config = jsonObjectSchema.parse(parsed.data);
      }

      const patch = { ...fields, ...(config === undefined ? {} : { config }) };
      const updated = await repository.update(id, compact(patch));
      return toTaxProfileDto(updated);
    }),
});
