import { createHash } from "node:crypto";
import type { RateLimitDecision, RateLimitRule, RateLimitScope, RateLimitStore } from "./types";

export type RateLimitRules = Readonly<Record<RateLimitScope, RateLimitRule>>;

/** Turns a caller's identifier (an IP address, a token id) into the key stored in the counter. */
export type RateLimitKeyHasher = (scope: RateLimitScope, key: string) => string;

export interface RateLimiterOptions {
  readonly store: RateLimitStore;
  readonly rules: RateLimitRules;
  /** Injected for tests; defaults to `Date.now`. */
  readonly now?: () => number;
  /** Defaults to {@link defaultRateLimitKey}, which hashes the identifier. */
  readonly hashKey?: RateLimitKeyHasher;
}

export interface RateLimiter {
  readonly rules: RateLimitRules;
  /** Count one request for `key` in `scope` and decide whether it may proceed. */
  check(scope: RateLimitScope, key: string): Promise<RateLimitDecision>;
}

/**
 * Hash the scope and identifier with SHA-256. The store then holds no IP address or token id in
 * clear text, and the same value used on both surfaces gets independent buckets.
 */
export function defaultRateLimitKey(scope: RateLimitScope, key: string): string {
  return createHash("sha256").update(`${scope}\u0000${key}`).digest("hex");
}

/**
 * A fixed-window rate limiter. It computes the window from the injected clock, asks the store to
 * atomically count the request, and turns the count into a decision with `Retry-After` seconds.
 */
export function createRateLimiter({
  store,
  rules,
  now = Date.now,
  hashKey = defaultRateLimitKey,
}: RateLimiterOptions): RateLimiter {
  return {
    rules,
    async check(scope, key): Promise<RateLimitDecision> {
      const rule = rules[scope];
      const windowMs = rule.windowSeconds * 1_000;
      const at = now();
      const windowStart = Math.floor(at / windowMs) * windowMs;
      const count = await store.increment({
        key: hashKey(scope, key),
        windowStart,
        windowMs,
        now: at,
      });

      const resetAt = windowStart + windowMs;
      return {
        allowed: count <= rule.limit,
        limit: rule.limit,
        remaining: Math.max(0, rule.limit - count),
        resetAt,
        retryAfterSeconds: Math.max(1, Math.ceil((resetAt - at) / 1_000)),
      };
    },
  };
}
