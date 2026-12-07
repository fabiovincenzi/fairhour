import { createRestHandler } from "@fairhour/api";

import { createRestBackend } from "../_backend";
import { logger } from "@/lib/trpc/logger";
import { createSessionResolver } from "@/lib/trpc/session";

// The public API resolves a session and a workspace from the request: never cache or prerender it.
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const handler = createRestHandler({
  resolver: createSessionResolver(),
  backend: (context) => createRestBackend(context),
  logger,
});

export { handler as DELETE, handler as GET, handler as PATCH, handler as POST };
