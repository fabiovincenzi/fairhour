import type { ResolvedRequest, SessionResolver } from "@fairhour/api";

const anonymous: ResolvedRequest = { session: null, workspace: null };

/**
 * The session resolver the route handler and the server caller inject into the tRPC context.
 *
 * Authentication lands in DATA-006 (Better Auth); until then every request is anonymous. This
 * resolver never trusts a cookie or header on its own, so an unfinished auth integration cannot
 * widen access. DATA-006 replaces the body with the Better Auth implementation, keeping the
 * `SessionResolver` contract the API already understands.
 */
export function createSessionResolver(): SessionResolver {
  return {
    resolve: () => Promise.resolve(anonymous),
  };
}
