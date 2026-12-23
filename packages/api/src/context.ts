import type { Queryable } from "@fairhour/db";
import type { Logger } from "pino";
import type { GdprService } from "./gdpr/service";

/** Roles a person can have in a workspace (DATA-008 enforces the permission matrix). */
export type WorkspaceRole = "owner" | "admin" | "member" | "viewer";

/** The authenticated session, reduced to what an API procedure needs. */
export interface Session {
  readonly id: string;
  readonly userId: string;
  readonly expiresAt: Date;
}

/** The workspace selected for this request, with the caller's role in it. */
export interface Workspace {
  readonly id: string;
  /** The caller's membership in the workspace. */
  readonly membershipId: string;
  readonly role: WorkspaceRole;
}

/** What {@link SessionResolver} resolves from a request. */
export interface ResolvedRequest {
  readonly session: Session | null;
  readonly workspace: Workspace | null;
}

/**
 * Turns a request into `{ session, workspace }`. DATA-006 implements it with Better Auth; tests
 * inject a fake. The API never reads cookies or the database itself.
 */
export interface SessionResolver {
  resolve(request: Request): Promise<ResolvedRequest>;
}

/** The tRPC context available to every procedure. */
export interface Context {
  readonly session: Session | null;
  readonly workspace: Workspace | null;
  readonly logger: Logger;
  /** Account-wide GDPR use cases, wired by the app against the database store. */
  readonly gdprService?: GdprService;
  /** Secret that signs report share links; omitted when share links are disabled. */
  readonly shareLinkSecret?: string;
  /** True on a public demo instance (`DEMO_MODE=true`): destructive settings are disabled. */
  readonly demoMode?: boolean;
  /** The workspace-scoped database, injected by the wiring layer (the web app or tests). */
  readonly db: Queryable;
}

export interface CreateContextOptions {
  readonly request: Request;
  readonly resolver: SessionResolver;
  readonly logger: Logger;
  readonly gdprService?: GdprService;
  readonly shareLinkSecret?: string;
  readonly demoMode?: boolean;
  readonly db: Queryable;
}

/**
 * Build the tRPC context for one request. A workspace without a session is a resolver bug and is
 * rejected instead of trusted, so a broken resolver cannot widen access.
 */
export async function createContext({
  request,
  resolver,
  logger,
  gdprService,
  shareLinkSecret,
  demoMode,
  db,
}: CreateContextOptions): Promise<Context> {
  const resolved = await resolver.resolve(request);

  if (resolved.workspace !== null && resolved.session === null) {
    throw new Error("SessionResolver returned a workspace without a session");
  }

  return {
    session: resolved.session,
    workspace: resolved.workspace,
    logger,
    db,
    ...(gdprService === undefined ? {} : { gdprService }),
    ...(shareLinkSecret === undefined ? {} : { shareLinkSecret }),
    ...(demoMode === undefined ? {} : { demoMode }),
  };
}
