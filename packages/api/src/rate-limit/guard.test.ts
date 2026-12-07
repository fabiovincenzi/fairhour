import { describe, expect, it } from "vitest";
import { createRateLimitGuard } from "./guard";
import { createRateLimiter } from "./limiter";
import { createMemoryRateLimitStore } from "./memory-store";

const rules = {
  auth: { limit: 1, windowSeconds: 60 },
  api: { limit: 2, windowSeconds: 60 },
};

function guard() {
  return createRateLimitGuard(
    createRateLimiter({ store: createMemoryRateLimitStore(), rules, now: () => 0 }),
  );
}

describe("createRateLimitGuard", () => {
  it("limits authentication endpoints per client", async () => {
    const limiter = guard();
    const first = new Request("http://localhost/api/auth/sign-in", {
      headers: { "x-forwarded-for": "203.0.113.7" },
    });

    await expect(limiter.checkAuth(first)).resolves.toMatchObject({ allowed: true });
    await expect(limiter.checkAuth(first)).resolves.toMatchObject({ allowed: false });
  });

  it("limits the public API per token", async () => {
    const limiter = guard();

    await expect(limiter.checkApiToken("token-1")).resolves.toMatchObject({ allowed: true });
    await expect(limiter.checkApiToken("token-1")).resolves.toMatchObject({ allowed: true });
    await expect(limiter.checkApiToken("token-1")).resolves.toMatchObject({ allowed: false });
    await expect(limiter.checkApiToken("token-2")).resolves.toMatchObject({ allowed: true });
  });
});
