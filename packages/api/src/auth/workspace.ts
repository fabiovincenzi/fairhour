import type { Database } from "@fairhour/db";
import { memberships, workspaces } from "@fairhour/db";
import { and, asc, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import type { Workspace } from "../context";

/** The header a client uses to choose one of the user's workspaces for the request. */
export const WORKSPACE_HEADER = "x-workspace-id";

const workspaceRoleSchema = z.enum(["owner", "admin", "member", "viewer"]);

const membershipRowSchema = z.object({
  id: z.uuid(),
  role: workspaceRoleSchema,
});

export interface WorkspaceLookup {
  /** The preferred workspace when the user is a member of it, otherwise their oldest workspace. */
  findForUser(userId: string, workspaceId?: string): Promise<Workspace | null>;
}

/**
 * Resolve the active workspace from memberships. An explicit workspace id never falls back to
 * another workspace, so a stale header cannot silently widen a request to a different tenant.
 */
export function createWorkspaceLookup(db: Database): WorkspaceLookup {
  return {
    async findForUser(userId, workspaceId) {
      const where =
        workspaceId === undefined
          ? and(eq(memberships.userId, userId), isNull(workspaces.archivedAt))
          : and(
              eq(memberships.userId, userId),
              eq(memberships.workspaceId, workspaceId),
              isNull(workspaces.archivedAt),
            );

      const rows = await db
        .select({ id: memberships.workspaceId, role: memberships.role })
        .from(memberships)
        .innerJoin(workspaces, eq(workspaces.id, memberships.workspaceId))
        .where(where)
        .orderBy(asc(memberships.createdAt), asc(memberships.id))
        .limit(1);

      const row = rows[0];
      if (row === undefined) return null;

      const parsed = membershipRowSchema.parse(row);
      return { id: parsed.id, role: parsed.role };
    },
  };
}
