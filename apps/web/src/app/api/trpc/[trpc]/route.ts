import { appRouter, createContext } from "@fairhour/api";
import { fetchRequestHandler } from "@trpc/server/adapters/fetch";

import { getGdprService } from "@/lib/trpc/gdpr";
import { logger } from "@/lib/trpc/logger";
import { createSessionResolver } from "@/lib/trpc/session";

// The handler reads cookies and the database session: never cache or prerender it.
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const resolver = createSessionResolver();

function handler(request: Request): Promise<Response> {
  return fetchRequestHandler({
    endpoint: "/api/trpc",
    req: request,
    router: appRouter,
    createContext: () =>
      createContext({ request, resolver, logger, gdprService: getGdprService() }),
  });
}

export { handler as GET, handler as POST };
