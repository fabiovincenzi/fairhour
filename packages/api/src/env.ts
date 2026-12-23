import { demoModeSchema } from "@fairhour/db";
import { z } from "zod";

const shareLinkSecretSchema = z.preprocess(
  (value) => (value === "" ? undefined : value),
  z
    .string()
    .min(1)
    .refine((value) => !value.startsWith("replace-me"), {
      error: "SHARE_LINK_SECRET is a placeholder from .env.example; replace it with a real secret",
    })
    .optional(),
);

/**
 * Environment variables read by `@fairhour/api`. Validated once at the process boundary. Share
 * links stay disabled when `SHARE_LINK_SECRET` is unset (the public demo and tests that do not
 * use them).
 */
export const envSchema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    LOG_LEVEL: z
      .enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"])
      .default("info"),
    APP_URL: z.url({ protocol: /^https?$/ }).default("http://localhost:3000"),
    DEMO_MODE: demoModeSchema,
    SHARE_LINK_SECRET: shareLinkSecretSchema,
  })
  .superRefine((env, ctx) => {
    if (
      env.NODE_ENV === "production" &&
      env.SHARE_LINK_SECRET !== undefined &&
      env.SHARE_LINK_SECRET.length < 32
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["SHARE_LINK_SECRET"],
        message: "SHARE_LINK_SECRET must be at least 32 characters in production",
      });
    }
  });

export type Env = z.infer<typeof envSchema>;

/**
 * Validate the environment. Pass `process.env` (the default) in production and a plain object in
 * tests, so the schema stays pure and the API does not read globals at import time.
 */
export function parseEnv(source: Record<string, string | undefined> = process.env): Env {
  return envSchema.parse(source);
}
