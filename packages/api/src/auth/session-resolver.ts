import type { SessionResolver } from "../context";

/** The authenticated session, reduced to what the API context needs. */
export interface AuthSession {
  readonly id: string;
  readonly userId: string;
  readonly expiresAt: Date;
}

/** Looks up the session for a request from its headers (the Better Auth cookie). */
export type SessionLookup = (headers: Headers) => Promise<AuthSession | null>;

/**
 * Implement the API's `SessionResolver` contract on top of a session lookup. The workspace is left
 * null: workspace selection lands with DATA-008, which resolves memberships from the session's user.
 */
export function createSessionResolver(lookup: SessionLookup): SessionResolver {
  return {
    resolve: async (request) => {
      const session = await lookup(request.headers);
      if (session === null) {
        return { session: null, workspace: null };
      }
      return {
        session: {
          id: session.id,
          userId: session.userId,
          expiresAt: session.expiresAt,
        },
        workspace: null,
      };
    },
  };
}
