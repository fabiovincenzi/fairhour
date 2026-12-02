import type { SessionResolver } from "@fairhour/api";

import { getAuth } from "@/lib/auth/server";

/**
 * The session resolver the route handler and the server caller inject into the tRPC context:
 * Better Auth's database session plus the workspace resolved from the user's memberships.
 * Resolved lazily so importing this module needs no secrets (for example at build time).
 */
export function createSessionResolver(): SessionResolver {
  return {
    resolve: (request) => getAuth().sessionResolver.resolve(request),
  };
}
