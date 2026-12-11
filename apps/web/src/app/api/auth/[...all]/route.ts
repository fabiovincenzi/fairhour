import { enforceRateLimit, rateLimitHeaders } from "@fairhour/api";

import { getAuth } from "@/lib/auth/server";
import { getRateLimitGuard } from "@/lib/rate-limit";

// Sign-in, OAuth callbacks, magic-link verification and sign-out: never cached or prerendered.
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

async function handler(request: Request): Promise<Response> {
  const decision = await getRateLimitGuard().checkAuth(request);
  const blocked = enforceRateLimit(decision);
  if (blocked !== null) return blocked;

  const response = await getAuth().handler(request);
  for (const [name, value] of Object.entries(rateLimitHeaders(decision))) {
    response.headers.set(name, value);
  }
  return response;
}

export { handler as GET, handler as POST };
