import type { ResolvedRequest, SessionResolver } from "../context";
import { WORKSPACE_HEADER, type WorkspaceLookup } from "./workspace";

interface AuthSession {
  readonly session: {
    readonly id: string;
    readonly userId: string;
    readonly expiresAt: Date | string;
  };
}

/** The part of the Better Auth instance the session resolver uses. */
export interface AuthSessionReader {
  readonly api: {
    getSession(input: { readonly headers: Headers }): Promise<AuthSession | null>;
  };
}

export interface CreateSessionResolverOptions {
  readonly auth: AuthSessionReader;
  readonly workspaces: WorkspaceLookup;
}

/**
 * Implement DATA-017's `SessionResolver` with Better Auth database sessions. The resolver reads
 * the session cookie through Better Auth and then maps it to the active workspace from the
 * `x-workspace-id` header, falling back to the user's oldest workspace.
 */
export function createSessionResolver({
  auth,
  workspaces,
}: CreateSessionResolverOptions): SessionResolver {
  return {
    async resolve(request): Promise<ResolvedRequest> {
      const resolved = await auth.api.getSession({ headers: request.headers });
      if (resolved === null) return { session: null, workspace: null };

      const { session } = resolved;
      const sessionView = {
        id: session.id,
        userId: session.userId,
        expiresAt: new Date(session.expiresAt),
      };
      const requestedWorkspace = request.headers.get(WORKSPACE_HEADER) ?? undefined;
      const workspace = await workspaces.findForUser(session.userId, requestedWorkspace);

      return { session: sessionView, workspace };
    },
  };
}
