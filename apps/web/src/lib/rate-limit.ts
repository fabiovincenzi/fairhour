import {
  createRateLimit,
  createRateLimitGuard,
  parseRateLimitEnv,
  type RateLimitGuard,
} from "@fairhour/api";

import { getDatabase } from "@/lib/db";

let guard: RateLimitGuard | undefined;

/**
 * The process-wide rate-limit guard shared by the auth and API route handlers, so both surfaces
 * use the same in-memory counters. Created on first use: a build without a database URL for the
 * default memory store still succeeds.
 */
export function getRateLimitGuard(): RateLimitGuard {
  if (guard === undefined) {
    const env = parseRateLimitEnv();
    guard = createRateLimitGuard(
      createRateLimit({
        env,
        ...(env.RATE_LIMIT_STORE === "postgres" ? { sql: getDatabase().sql } : {}),
      }),
    );
  }
  return guard;
}
