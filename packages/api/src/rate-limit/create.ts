import { rateLimitRules, type RateLimitEnv } from "./env";
import { createRateLimiter, type RateLimitKeyHasher, type RateLimiter } from "./limiter";
import { createMemoryRateLimitStore } from "./memory-store";
import { createPostgresRateLimitStore, type RateLimitSql } from "./postgres-store";
import type { RateLimitStore } from "./types";

export interface CreateRateLimitStoreOptions {
  /** The database client; required only when `RATE_LIMIT_STORE=postgres`. */
  readonly sql?: RateLimitSql;
}

/**
 * Build the configured counter store. Memory is the default; PostgreSQL is opt-in for deployments
 * with several instances, and asking for it without a database client is a configuration error.
 */
export function createRateLimitStore(
  env: RateLimitEnv,
  { sql }: CreateRateLimitStoreOptions = {},
): RateLimitStore {
  if (env.RATE_LIMIT_STORE === "memory") return createMemoryRateLimitStore();
  if (sql === undefined) {
    throw new Error("RATE_LIMIT_STORE=postgres requires a database connection");
  }
  return createPostgresRateLimitStore(sql);
}

export interface CreateRateLimitOptions {
  readonly env: RateLimitEnv;
  readonly sql?: RateLimitSql;
  /** Injected for tests; defaults to `Date.now`. */
  readonly now?: () => number;
  /** Defaults to SHA-256 hashing of scope and identifier. */
  readonly hashKey?: RateLimitKeyHasher;
}

/** Build the rate limiter from validated environment values. */
export function createRateLimit({ env, sql, now, hashKey }: CreateRateLimitOptions): RateLimiter {
  const store = createRateLimitStore(env, sql === undefined ? {} : { sql });
  return createRateLimiter({
    store,
    rules: rateLimitRules(env),
    ...(now === undefined ? {} : { now }),
    ...(hashKey === undefined ? {} : { hashKey }),
  });
}
