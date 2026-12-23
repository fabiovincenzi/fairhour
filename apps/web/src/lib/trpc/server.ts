import { createCaller, createContext, parseEnv } from "@fairhour/api";
import { headers } from "next/headers";

import { getGdprService } from "./gdpr";
import { getDatabase } from "@/lib/db";
import { logger } from "./logger";
import { createSessionResolver } from "./session";

/**
 * Build a typed caller for React Server Components. The router runs in-process: no HTTP round
 * trip, no serialization, but the same procedures, context and error mapping as the route
 * handler. Call it inside a component (or a function it awaits) so Next.js request APIs are
 * available.
 */
export async function createServerCaller() {
  const requestHeaders = new Headers();
  const incomingHeaders = await headers();
  incomingHeaders.forEach((value, key) => {
    requestHeaders.set(key, value);
  });

  const env = parseEnv();
  const request = new Request(new URL("/api/trpc", env.APP_URL), {
    headers: requestHeaders,
  });
  const context = await createContext({
    request,
    resolver: createSessionResolver(),
    logger,
    gdprService: getGdprService(),
    demoMode: env.DEMO_MODE,
    ...(env.SHARE_LINK_SECRET === undefined ? {} : { shareLinkSecret: env.SHARE_LINK_SECRET }),
    db: getDatabase().db,
  });

  return createCaller(context);
}
