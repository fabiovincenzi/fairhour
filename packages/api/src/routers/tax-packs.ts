import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { taxPackRegistry } from "../tax-packs";
import { publicProcedure, router } from "../trpc";

/** A BCP 47 language tag, validated before it reaches the message formatter. */
const localeSchema = z.string().refine(
  (value) => {
    try {
      return Intl.getCanonicalLocales(value).length > 0;
    } catch {
      return false;
    }
  },
  { error: "Expected a BCP 47 language tag" },
);

/** Input of `taxPacks.list`: the locale for the pack names and descriptions. */
export const taxPacksListInput = z.object({ locale: localeSchema.optional() }).strict().optional();

/** Input of `taxPacks.describe`: the pack id and the locale for its name and description. */
export const taxPacksDescribeInput = z
  .object({ id: z.string().min(1), locale: localeSchema.optional() })
  .strict();

/**
 * The installed tax packs. `list` feeds the settings pack selector; `describe` adds the pack's
 * configuration JSON Schema so the form can be generated from it (WEB-008). Public: it exposes
 * only pack metadata, never workspace data.
 */
export const taxPacksRouter = router({
  list: publicProcedure
    .input(taxPacksListInput)
    .query(({ input }) => taxPackRegistry.list(input?.locale)),
  describe: publicProcedure.input(taxPacksDescribeInput).query(({ input }) => {
    const pack = taxPackRegistry.describe(input.id, input.locale);
    if (pack === undefined) {
      throw new TRPCError({ code: "NOT_FOUND", message: `Unknown tax pack "${input.id}"` });
    }
    return pack;
  }),
});
