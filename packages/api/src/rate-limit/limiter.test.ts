import { describe, expect, it, vi } from "vitest";
import { createRateLimiter, defaultRateLimitKey, type RateLimitRules } from "./limiter";
import { createMemoryRateLimitStore } from "./memory-store";
import type { RateLimitStore } from "./types";

const rules: RateLimitRules = {
  auth: { limit: 2, windowSeconds: 60 },
  api: { limit: 3, windowSeconds: 30 },
};

describe("createRateLimiter", () => {
  it("allows requests up to the limit, then blocks until the window resets", async () => {
    let now = 1_000_000;
    const limiter = createRateLimiter({
      store: createMemoryRateLimitStore(),
      rules,
      now: () => now,
    });

    await expect(limiter.check("auth", "1.2.3.4")).resolves.toEqual({
      allowed: true,
      limit: 2,
      remaining: 1,
      resetAt: 1_020_000,
      retryAfterSeconds: 20,
    });
    await expect(limiter.check("auth", "1.2.3.4")).resolves.toMatchObject({
      allowed: true,
      remaining: 0,
    });
    await expect(limiter.check("auth", "1.2.3.4")).resolves.toMatchObject({
      allowed: false,
      remaining: 0,
      retryAfterSeconds: 20,
    });

    now = 1_020_000;
    await expect(limiter.check("auth", "1.2.3.4")).resolves.toEqual({
      allowed: true,
      limit: 2,
      remaining: 1,
      resetAt: 1_080_000,
      retryAfterSeconds: 60,
    });
  });

  it("keeps independent buckets per key and per scope", async () => {
    const limiter = createRateLimiter({ store: createMemoryRateLimitStore(), rules, now: () => 0 });

    await limiter.check("auth", "client-a");
    await limiter.check("auth", "client-a");
    await expect(limiter.check("auth", "client-a")).resolves.toMatchObject({ allowed: false });

    await expect(limiter.check("auth", "client-b")).resolves.toMatchObject({ allowed: true });
    await expect(limiter.check("api", "client-a")).resolves.toMatchObject({ allowed: true });
  });

  it("passes the hashed key and the aligned window to the store", async () => {
    const increment = vi.fn<RateLimitStore["increment"]>().mockResolvedValue(1);
    const limiter = createRateLimiter({
      store: { increment },
      rules,
      now: () => 1_000_000,
    });

    await limiter.check("api", "1.2.3.4");

    expect(increment).toHaveBeenCalledWith({
      key: defaultRateLimitKey("api", "1.2.3.4"),
      windowStart: 1_000_000 - (1_000_000 % 30_000),
      windowMs: 30_000,
      now: 1_000_000,
    });
  });

  it("uses an injected hash function", async () => {
    const store = createMemoryRateLimitStore();
    const hashKey = vi.fn((scope: string, key: string) => `${scope}:${key}`);
    const limiter = createRateLimiter({ store, rules, hashKey, now: () => 0 });

    await limiter.check("api", "token-1");

    expect(hashKey).toHaveBeenCalledWith("api", "token-1");
    await expect(limiter.check("api", "token-1")).resolves.toMatchObject({ allowed: true });
  });

  it("exposes the rules it uses", () => {
    const limiter = createRateLimiter({ store: createMemoryRateLimitStore(), rules });
    expect(limiter.rules).toBe(rules);
  });
});

describe("defaultRateLimitKey", () => {
  it("hashes the identifier instead of storing it in clear text", () => {
    const key = defaultRateLimitKey("auth", "1.2.3.4");

    expect(key).toMatch(/^[a-f0-9]{64}$/);
    expect(key).not.toContain("1.2.3.4");
    expect(key).not.toBe(defaultRateLimitKey("api", "1.2.3.4"));
  });
});
