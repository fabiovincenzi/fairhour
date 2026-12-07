import type { RateLimiter } from "./limiter";
import { clientRateLimitKey } from "./request";
import type { RateLimitDecision } from "./types";

/** The rate-limit checks the HTTP layers call before doing any work. */
export interface RateLimitGuard {
  /**
   * Sign-in, magic-link request and token exchange: one bucket per client, so a brute-force or
   * mail-bomb attempt cannot walk through every identity.
   */
  checkAuth(request: Request): Promise<RateLimitDecision>;
  /** The public REST API: one bucket per personal access token. */
  checkApiToken(tokenId: string): Promise<RateLimitDecision>;
}

/**
 * Bind a limiter to the two protected surfaces. The caller turns a blocked decision into a `429`
 * with {@link enforceRateLimit} and passes an allowed decision's headers through.
 */
export function createRateLimitGuard(limiter: RateLimiter): RateLimitGuard {
  return {
    checkAuth: (request) => limiter.check("auth", clientRateLimitKey(request)),
    checkApiToken: (tokenId) => limiter.check("api", tokenId),
  };
}
