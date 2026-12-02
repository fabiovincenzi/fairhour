import type { SessionResolver, Workspace } from "../context";

/** The authenticated session, reduced to what the API context needs. */
export interface AuthSession {
  readonly id: string;
  readonly userId: string;
  readonly expiresAt: Date;
}

/** Looks up the session for a request from its headers (the Better Auth cookie). */
export type SessionLookup = (headers: Headers) => Promise<AuthSession | null>;

/**
 * Finds the workspace a signed-in user acts in: the preferred one when they are a member of it,
 * otherwise their default workspace, or null when they belong to none. The production wiring backs
 * it with `WorkspaceDirectory.resolveContext` from `@fairhour/db`.
 */
export type WorkspaceLookup = (
  userId: string,
  preferredWorkspaceId: string | null,
) => Promise<Workspace | null>;

/** Request header naming the workspace a client wants to act in. */
export const WORKSPACE_HEADER = "x-fairhour-workspace";

/** Cookie the web app sets when the user switches workspace (the header wins over it). */
export const WORKSPACE_COOKIE = "fairhour_workspace";

/** The workspace a request asks for, from the header or the cookie; null when it names none. */
export function preferredWorkspaceId(headers: Headers): string | null {
  const header = headers.get(WORKSPACE_HEADER)?.trim();
  if (header !== undefined && header !== "") return header;

  for (const part of (headers.get("cookie") ?? "").split(";")) {
    const separator = part.indexOf("=");
    if (separator === -1) continue;
    if (part.slice(0, separator).trim() !== WORKSPACE_COOKIE) continue;
    const value = part.slice(separator + 1).trim();
    try {
      const decoded = decodeURIComponent(value);
      return decoded === "" ? null : decoded;
    } catch {
      return null;
    }
  }
  return null;
}

/**
 * Implement the API's `SessionResolver` contract on top of a session lookup and, optionally, a
 * workspace lookup. The workspace is always resolved from the user's own memberships, so a request
 * that names a workspace the user does not belong to gets their default workspace instead.
 */
export function createSessionResolver(
  lookup: SessionLookup,
  workspaceLookup?: WorkspaceLookup,
): SessionResolver {
  return {
    resolve: async (request) => {
      const session = await lookup(request.headers);
      if (session === null) {
        return { session: null, workspace: null };
      }
      const workspace =
        workspaceLookup === undefined
          ? null
          : await workspaceLookup(session.userId, preferredWorkspaceId(request.headers));
      return {
        session: {
          id: session.id,
          userId: session.userId,
          expiresAt: session.expiresAt,
        },
        workspace,
      };
    },
  };
}
