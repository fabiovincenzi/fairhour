import { demoModeSchema } from "@fairhour/db";
import { z } from "zod";

/** Environment variables read by `@fairhour/api`. Validated once at the process boundary. */
export const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]).default("info"),
  APP_URL: z.url({ protocol: /^https?$/ }).default("http://localhost:3000"),
  DEMO_MODE: demoModeSchema,
});

export type Env = z.infer<typeof envSchema>;

/**
 * Validate the environment. Pass `process.env` (the default) in production and a plain object in
 * tests, so the schema stays pure and the API does not read globals at import time.
 */
export function parseEnv(source: Record<string, string | undefined> = process.env): Env {
  return envSchema.parse(source);
}
