import { z } from "zod";

/**
 * `DEMO_MODE` as a boolean: unset or empty is false, `true` and `false` are accepted
 * case-insensitively with optional surrounding whitespace. Any other value is a configuration
 * error, like `MIGRATE_ON_BOOT`.
 */
export const demoModeSchema = z
  .string()
  .optional()
  .transform((value) => (value ?? "").trim().toLowerCase())
  .pipe(z.enum(["", "true", "false"]))
  .transform((value) => value === "true");

/** Parse `DEMO_MODE` from an environment; throws on a value other than true or false. */
export function parseDemoMode(source: Record<string, string | undefined> = process.env): boolean {
  const parsed = demoModeSchema.safeParse(source.DEMO_MODE);
  if (!parsed.success) {
    throw new Error("DEMO_MODE must be 'true' or 'false'");
  }
  return parsed.data;
}
