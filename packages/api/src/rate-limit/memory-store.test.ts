import { describe, expect, it } from "vitest";
import { createMemoryRateLimitStore, DEFAULT_MAX_ENTRIES } from "./memory-store";

const at = (now: number, windowStart = 0, windowMs = 1_000) =>
  ({ key: "client", windowStart, windowMs, now }) as const;

describe("createMemoryRateLimitStore", () => {
  it("counts requests in the same window and resets when the window changes", async () => {
    const store = createMemoryRateLimitStore();

    await expect(store.increment(at(0))).resolves.toBe(1);
    await expect(store.increment(at(10))).resolves.toBe(2);

    await expect(store.increment(at(1_000, 1_000))).resolves.toBe(1);
    expect(store.size()).toBe(1);
  });

  it("keeps a counter per key", async () => {
    const store = createMemoryRateLimitStore();

    await store.increment({ key: "a", windowStart: 0, windowMs: 1_000, now: 0 });
    await store.increment({ key: "a", windowStart: 0, windowMs: 1_000, now: 0 });
    await store.increment({ key: "b", windowStart: 0, windowMs: 1_000, now: 0 });

    expect(store.size()).toBe(2);
    await expect(
      store.increment({ key: "a", windowStart: 0, windowMs: 1_000, now: 0 }),
    ).resolves.toBe(3);
    await expect(
      store.increment({ key: "b", windowStart: 0, windowMs: 1_000, now: 0 }),
    ).resolves.toBe(2);
  });

  it("replaces a stale window for the same key", async () => {
    const store = createMemoryRateLimitStore();

    await store.increment(at(0));
    await expect(store.increment(at(2_000, 2_000))).resolves.toBe(1);
    expect(store.size()).toBe(1);
  });

  it("drops expired counters when it reaches the entry ceiling", async () => {
    const store = createMemoryRateLimitStore({ maxEntries: 2 });

    await store.increment(at(0, 0));
    await store.increment({ key: "b", windowStart: 0, windowMs: 1_000, now: 0 });
    expect(store.size()).toBe(2);

    await store.increment({ key: "c", windowStart: 2_000, windowMs: 1_000, now: 2_000 });

    expect(store.size()).toBe(1);
  });

  it("evicts the oldest key when nothing has expired", async () => {
    const store = createMemoryRateLimitStore({ maxEntries: 2 });

    await store.increment({ key: "a", windowStart: 0, windowMs: 1_000, now: 0 });
    await store.increment({ key: "b", windowStart: 0, windowMs: 1_000, now: 0 });
    await store.increment({ key: "c", windowStart: 0, windowMs: 1_000, now: 0 });

    expect(store.size()).toBe(2);
    // `a` was evicted, so its counter starts over instead of continuing at 2.
    await expect(
      store.increment({ key: "a", windowStart: 0, windowMs: 1_000, now: 0 }),
    ).resolves.toBe(1);
  });

  it("clears every counter", async () => {
    const store = createMemoryRateLimitStore();
    await store.increment(at(0));
    expect(store.size()).toBe(1);

    store.clear();

    expect(store.size()).toBe(0);
  });

  it("documents a bounded default", () => {
    expect(DEFAULT_MAX_ENTRIES).toBe(100_000);
  });
});
