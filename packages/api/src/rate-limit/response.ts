import type { RateLimitDecision } from "./types";

/** Error message of a `429`; deliberately generic, so it reveals no identifiers. */
export const RATE_LIMITED_MESSAGE = "Too many requests";

/** Standard rate-limit headers for any response, allowed or blocked. */
export function rateLimitHeaders(decision: RateLimitDecision): Record<string, string> {
  return {
    "RateLimit-Limit": String(decision.limit),
    "RateLimit-Remaining": String(decision.remaining),
    "RateLimit-Reset": String(decision.retryAfterSeconds),
  };
}

/**
 * Build the `429 Too Many Requests` response. `Retry-After` tells the client and any proxy how
 * many seconds remain before the window resets.
 */
export function rateLimitResponse(decision: RateLimitDecision): Response {
  return new Response(JSON.stringify({ error: RATE_LIMITED_MESSAGE }), {
    status: 429,
    headers: {
      "cache-control": "no-store",
      "content-type": "application/json; charset=utf-8",
      "retry-after": String(decision.retryAfterSeconds),
      ...rateLimitHeaders(decision),
    },
  });
}

/**
 * Turn a decision into a response only when the request is blocked, so a handler can do:
 * `const blocked = enforceRateLimit(decision); if (blocked) return blocked;`
 */
export function enforceRateLimit(decision: RateLimitDecision): Response | null {
  return decision.allowed ? null : rateLimitResponse(decision);
}
