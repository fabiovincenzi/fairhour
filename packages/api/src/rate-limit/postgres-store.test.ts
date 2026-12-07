import { describe, expect, it } from "vitest";
import {
  createPostgresRateLimitStore,
  PRUNE_INTERVAL_MS,
  RATE_LIMIT_TABLE,
  type RateLimitSql,
} from "./postgres-store";

interface FakeSqlOptions {
  readonly insertRows?: unknown;
  readonly failure?: Error;
}

function fakeSql({ insertRows = [{ count: 1 }], failure }: FakeSqlOptions = {}): {
  calls: unknown[][];
  sql: RateLimitSql;
} {
  const calls: unknown[][] = [];
  return {
    calls,
    sql: {
      unsafe: (...args: [string, unknown[]?]) => {
        calls.push(args);
        if (failure !== undefined && calls.length === 1) return Promise.reject(failure);
        if (args[0].includes("insert into")) return Promise.resolve(insertRows);
        return Promise.resolve(undefined);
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
  it("creates the table and index, prunes and returns the counter from the upsert", async () => {
    const { calls, sql } = fakeSql({ insertRows: [{ count: "2" }] });
    const store = createPostgresRateLimitStore(sql);

    await expect(store.increment(increment)).resolves.toBe(2);

    expect(calls).toHaveLength(4);
    expect(calls[0]?.[0]).toContain(`create table if not exists ${RATE_LIMIT_TABLE}`);
    expect(calls[1]?.[0]).toContain(
      `create index if not exists ${RATE_LIMIT_TABLE}_window_start_idx`,
    );
    expect(calls[2]?.[0]).toContain(`delete from ${RATE_LIMIT_TABLE}`);
    expect(calls[2]?.[1]).toEqual([new Date(0)]);
    expect(calls[3]?.[0]).toContain(`insert into ${RATE_LIMIT_TABLE}`);
    expect(calls[3]?.[1]).toEqual(["hashed-key", new Date(0), 60_000]);
  });

  it("exposes init and does not run the DDL twice", async () => {
    const { calls, sql } = fakeSql();
    const store = createPostgresRateLimitStore(sql);

    await store.init();
    await store.init();
    await store.increment(increment);

    const createTable = calls.filter((call) =>
      String(call[0]).includes("create table if not exists"),
    );
    const createIndex = calls.filter((call) =>
      String(call[0]).includes("create index if not exists"),
    );
    expect(createTable).toHaveLength(1);
    expect(createIndex).toHaveLength(1);
  });

  it("prunes expired windows at most once per interval", async () => {
    const { calls, sql } = fakeSql();
    const store = createPostgresRateLimitStore(sql);

    await store.increment(increment);
    await store.increment({ ...increment, now: PRUNE_INTERVAL_MS - 1 });
    await store.increment({ ...increment, now: PRUNE_INTERVAL_MS });

    const prunes = calls.filter((call) => String(call[0]).includes("delete from"));
    expect(prunes).toHaveLength(2);
    expect(prunes[1]?.[1]).toEqual([new Date(PRUNE_INTERVAL_MS)]);
  });

  it("retries init after a transient database failure", async () => {
    const failure = new Error("connection reset");
    const { calls, sql } = fakeSql({ failure });
    const store = createPostgresRateLimitStore(sql);

    await expect(store.init()).rejects.toBe(failure);
    await expect(store.init()).resolves.toBeUndefined();
    await expect(store.increment(increment)).resolves.toBe(1);

    expect(calls.filter((call) => String(call[0]).includes("create table"))).toHaveLength(2);
  });

  it("rejects an empty result set", async () => {
    const { sql } = fakeSql({ insertRows: [] });
    const store = createPostgresRateLimitStore(sql);

    await expect(store.increment(increment)).rejects.toThrow(/Invalid rate limit counter row/);
  });

  it("rejects a malformed counter", async () => {
    const { sql } = fakeSql({ insertRows: [{ count: -1 }] });
    const store = createPostgresRateLimitStore(sql);

    await expect(store.increment(increment)).rejects.toThrow(/Invalid rate limit counter row/);
  });

  it("rejects a non-array result", async () => {
    const { sql } = fakeSql({ insertRows: { count: 1 } });
    const store = createPostgresRateLimitStore(sql);

    await expect(store.increment(increment)).rejects.toThrow(/Invalid rate limit counter row/);
  });
});
