import { describe, expect, it } from "vitest";
import {
  createPostgresRateLimitStore,
  RATE_LIMIT_TABLE,
  type RateLimitSql,
} from "./postgres-store";

function fakeSql(responses: unknown[]): { calls: unknown[][]; sql: RateLimitSql } {
  const calls: unknown[][] = [];
  return {
    calls,
    sql: {
      unsafe: (...args: [string, unknown[]?]) => {
        calls.push(args);
        const response = responses.shift();
        return Promise.resolve(response);
      },
    },
  };
}

const increment = {
  key: "hashed-key",
  windowStart: 0,
  windowMs: 60_000,
  now: 0,
};

describe("createPostgresRateLimitStore", () => {
  it("creates the table once and returns the counter from the upsert", async () => {
    const { calls, sql } = fakeSql([undefined, [{ count: "2" }]]);
    const store = createPostgresRateLimitStore(sql);

    await expect(store.increment(increment)).resolves.toBe(2);

    expect(calls).toHaveLength(2);
    expect(calls[0]?.[0]).toContain(`create table if not exists ${RATE_LIMIT_TABLE}`);
    expect(calls[1]?.[0]).toContain(`insert into ${RATE_LIMIT_TABLE}`);
    expect(calls[1]?.[1]).toEqual(["hashed-key", new Date(0)]);
  });

  it("exposes init and does not run the DDL twice", async () => {
    const { calls, sql } = fakeSql([undefined, [{ count: 1 }]]);
    const store = createPostgresRateLimitStore(sql);

    await store.init();
    await store.init();
    await store.increment(increment);

    expect(calls).toHaveLength(2);
  });

  it("retries init after a transient database failure", async () => {
    const failure = new Error("connection reset");
    const { calls, sql } = fakeSql([Promise.reject(failure), undefined, [{ count: 1 }]]);
    const store = createPostgresRateLimitStore(sql);

    await expect(store.init()).rejects.toBe(failure);
    await expect(store.init()).resolves.toBeUndefined();
    await expect(store.increment(increment)).resolves.toBe(1);

    expect(calls).toHaveLength(3);
  });

  it("rejects an empty result set", async () => {
    const { sql } = fakeSql([undefined, []]);
    const store = createPostgresRateLimitStore(sql);

    await expect(store.increment(increment)).rejects.toThrow(/Invalid rate limit counter row/);
  });

  it("rejects a malformed counter", async () => {
    const { sql } = fakeSql([undefined, [{ count: -1 }]]);
    const store = createPostgresRateLimitStore(sql);

    await expect(store.increment(increment)).rejects.toThrow(/Invalid rate limit counter row/);
  });

  it("rejects a non-array result", async () => {
    const { sql } = fakeSql([undefined, { count: 1 }]);
    const store = createPostgresRateLimitStore(sql);

    await expect(store.increment(increment)).rejects.toThrow(/Invalid rate limit counter row/);
  });
});
