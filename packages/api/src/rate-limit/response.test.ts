import { describe, expect, it } from "vitest";
import {
  enforceRateLimit,
  RATE_LIMITED_MESSAGE,
  rateLimitHeaders,
  rateLimitResponse,
} from "./response";
import type { RateLimitDecision } from "./types";

const blocked: RateLimitDecision = {
  allowed: false,
  limit: 10,
  remaining: 0,
  resetAt: 1_020_000,
  retryAfterSeconds: 20,
};

const allowed: RateLimitDecision = {
  allowed: true,
  limit: 10,
  remaining: 9,
  resetAt: 1_020_000,
  retryAfterSeconds: 20,
};

describe("rateLimitHeaders", () => {
  it("reports the limit, the remaining requests and the reset", () => {
    expect(rateLimitHeaders(allowed)).toEqual({
      "RateLimit-Limit": "10",
      "RateLimit-Remaining": "9",
      "RateLimit-Reset": "20",
    });
  });
});

describe("rateLimitResponse", () => {
  it("returns 429 with Retry-After and no-store caching", async () => {
    const response = rateLimitResponse(blocked);

    expect(response.status).toBe(429);
    expect(response.headers.get("retry-after")).toBe("20");
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("content-type")).toBe("application/json; charset=utf-8");
    expect(response.headers.get("ratelimit-limit")).toBe("10");
    expect(response.headers.get("ratelimit-remaining")).toBe("0");
    expect(response.headers.get("ratelimit-reset")).toBe("20");
    await expect(response.json()).resolves.toEqual({ error: RATE_LIMITED_MESSAGE });
  });
});

describe("enforceRateLimit", () => {
  it("returns null when the request may proceed", () => {
    expect(enforceRateLimit(allowed)).toBeNull();
  });

  it("returns the 429 response when the request is blocked", () => {
    expect(enforceRateLimit(blocked)?.status).toBe(429);
  });
});
