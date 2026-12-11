/** The two protected surfaces: authentication endpoints and the public REST API. */
export type RateLimitScope = "auth" | "api";

/** How many requests one key may make in a fixed window. */
export interface RateLimitRule {
  readonly limit: number;
  readonly windowSeconds: number;
}

/** What a store needs to count one request for a key in a fixed window. */
export interface RateLimitIncrement {
  /** Already hashed by the limiter, so a personal identifier never reaches the store in plain text. */
  readonly key: string;
  /** Start of the fixed window, in epoch milliseconds. */
  readonly windowStart: number;
  /** Length of the fixed window, in milliseconds. */
  readonly windowMs: number;
  /** Current time, in epoch milliseconds; stores use it to drop expired counters. */
  readonly now: number;
}

/** Where rate-limit counters live: process memory or PostgreSQL. */
export interface RateLimitStore {
  /** Count one request and return the count for the current window (including this request). */
  increment(input: RateLimitIncrement): Promise<number>;
}

/** The outcome of one rate-limit check. */
export interface RateLimitDecision {
  readonly allowed: boolean;
  /** Requests allowed per window. */
  readonly limit: number;
  /** Requests left in the current window, never negative. */
  readonly remaining: number;
  /** When the current window ends, in epoch milliseconds. */
  readonly resetAt: number;
  /** Seconds until the window resets; safe to use as `Retry-After` on a `429`. */
  readonly retryAfterSeconds: number;
}
