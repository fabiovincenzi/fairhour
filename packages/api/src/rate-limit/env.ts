import { z } from "zod";
import type { RateLimitRule, RateLimitScope } from "./types";

/** A positive integer read from an environment variable (which is always a string). */
const positiveInteger = z.coerce.number().int().positive();

/**
 * Rate-limiting configuration. The defaults match `.env.example` and the environment reference:
 * ten authentication requests and three hundred API requests per minute, counted in memory.
 */
export const rateLimitEnvSchema = z.object({
  RATE_LIMIT_AUTH_MAX: positiveInteger.default(10),
  RATE_LIMIT_AUTH_WINDOW_SECONDS: positiveInteger.default(60),
  RATE_LIMIT_API_MAX: positiveInteger.default(300),
  RATE_LIMIT_API_WINDOW_SECONDS: positiveInteger.default(60),
  RATE_LIMIT_STORE: z.enum(["memory", "postgres"]).default("memory"),
});

export type RateLimitEnv = z.infer<typeof rateLimitEnvSchema>;

/** Validate the rate-limit environment without reading globals, so tests can pass a plain object. */
export function parseRateLimitEnv(
  source: Record<string, string | undefined> = process.env,
): RateLimitEnv {
  return rateLimitEnvSchema.parse(source);
}

/** The rules for both protected surfaces, derived from the environment. */
export function rateLimitRules(env: RateLimitEnv): Readonly<Record<RateLimitScope, RateLimitRule>> {
  return {
    auth: { limit: env.RATE_LIMIT_AUTH_MAX, windowSeconds: env.RATE_LIMIT_AUTH_WINDOW_SECONDS },
    api: { limit: env.RATE_LIMIT_API_MAX, windowSeconds: env.RATE_LIMIT_API_WINDOW_SECONDS },
  };
}
