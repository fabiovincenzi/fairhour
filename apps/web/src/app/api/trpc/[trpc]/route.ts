import {
  appRouter,
  createContext,
  enforceRateLimit,
  parseEnv,
  rateLimitHeaders,
} from "@fairhour/api";
import { fetchRequestHandler } from "@trpc/server/adapters/fetch";

import { getDatabase } from "@/lib/db";
import { getRateLimitGuard } from "@/lib/rate-limit";
import { getGdprService } from "@/lib/trpc/gdpr";
import { logger } from "@/lib/trpc/logger";
import { createSessionResolver } from "@/lib/trpc/session";

// The handler reads cookies and the database session: never cache or prerender it.
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const resolver = createSessionResolver();

async function handler(request: Request): Promise<Response> {
  const decision = await getRateLimitGuard().checkApi(request);
  const blocked = enforceRateLimit(decision);
  if (blocked !== null) return blocked;

  const response = await fetchRequestHandler({
    endpoint: "/api/trpc",
    req: request,
    router: appRouter,
    createContext: () => {
      const env = parseEnv();
      return createContext({
        request,
        resolver,
        logger,
        gdprService: getGdprService(),
        demoMode: env.DEMO_MODE,
        ...(env.SHARE_LINK_SECRET === undefined ? {} : { shareLinkSecret: env.SHARE_LINK_SECRET }),
        db: getDatabase().db,
      });
    },
  });

  for (const [name, value] of Object.entries(rateLimitHeaders(decision))) {
    response.headers.set(name, value);
  }
  return response;
}

export { handler as GET, handler as POST };
