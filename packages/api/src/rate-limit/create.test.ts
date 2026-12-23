import { describe, expect, it, vi } from "vitest";
import { createRateLimit, createRateLimitStore } from "./create";
import type { RateLimitEnv } from "./env";
import type { RateLimitSql } from "./postgres-store";

const memoryEnv: RateLimitEnv = {
  RATE_LIMIT_AUTH_MAX: 2,
  RATE_LIMIT_AUTH_WINDOW_SECONDS: 60,
  RATE_LIMIT_API_MAX: 3,
  RATE_LIMIT_API_WINDOW_SECONDS: 30,
  RATE_LIMIT_STORE: "memory",
};

const postgresEnv: RateLimitEnv = { ...memoryEnv, RATE_LIMIT_STORE: "postgres" };

function fakeSql(responses: unknown[]): RateLimitSql {
  return { unsafe: vi.fn(() => Promise.resolve(responses.shift())) };
}

describe("createRateLimitStore", () => {
  it("returns an in-memory store by default", async () => {
    const store = createRateLimitStore(memoryEnv);
    await expect(
      store.increment({ key: "key", windowStart: 0, windowMs: 1_000, now: 0 }),
    ).resolves.toBe(1);
  });

  it("requires a database client for the postgres store", () => {
    expect(() => createRateLimitStore(postgresEnv)).toThrow(
      /RATE_LIMIT_STORE=postgres requires a database connection/,
    );
  });

  it("builds the postgres store when a client is provided", async () => {
    // create table, create index, prune, then the upsert that returns the counter.
    const sql = fakeSql([undefined, undefined, undefined, [{ count: 4 }]]);
    const store = createRateLimitStore(postgresEnv, { sql });

    await expect(
      store.increment({ key: "key", windowStart: 0, windowMs: 1_000, now: 0 }),
    ).resolves.toBe(4);
  });
});

describe("createRateLimit", () => {
  it("uses the environment rules and the injected clock", async () => {
    const limiter = createRateLimit({ env: memoryEnv, now: () => 0 });

    await expect(limiter.check("auth", "client")).resolves.toEqual({
      allowed: true,
      limit: 2,
      remaining: 1,
      resetAt: 60_000,
      retryAfterSeconds: 60,
    });
    await expect(limiter.check("api", "token")).resolves.toMatchObject({
      limit: 3,
      resetAt: 30_000,
    });
  });

  it("uses an injected key hasher", async () => {
    const limiter = createRateLimit({
      env: memoryEnv,
      now: () => 0,
      hashKey: (scope, key) => `${scope}:${key}`,
    });

    await expect(limiter.check("auth", "client")).resolves.toMatchObject({ allowed: true });
  });
});
