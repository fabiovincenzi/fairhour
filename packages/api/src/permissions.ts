import { TRPCError } from "@trpc/server";
import type { WorkspaceRole } from "./context";
import { workspaceProcedure } from "./trpc";

/**
 * Every action a workspace member can attempt. Routers name the action they need through
 * {@link permittedProcedure}; nothing else checks roles.
 */
export const WORKSPACE_ACTIONS = [
  /** See the workspace, its clients, projects and tasks. */
  "workspace:read",
  /** Rename the workspace and change its non-billing defaults (time zone, locale). */
  "workspace:update",
  /** Billing-relevant settings: default currency, tax profile, invoice numbering. */
  "billing:manage",
  /** Archive or delete the workspace. */
  "workspace:delete",
  /** See the member list and pending invitations. */
  "members:read",
  /** Invite members and change or remove admins, members and viewers. */
  "members:manage",
  /** Grant, change or remove the owner role. */
  "owners:manage",
  /** Create, edit and archive clients, projects and tasks. */
  "projects:manage",
  /** Track and edit one's own time entries. */
  "time:track",
  /** Edit and delete other members' time entries. */
  "time:manage-others",
  /** Read reports and exports. */
  "reports:read",
] as const;

export type WorkspaceAction = (typeof WORKSPACE_ACTIONS)[number];

const ALL = ["owner", "admin", "member", "viewer"] as const satisfies readonly WorkspaceRole[];
const MANAGERS = ["owner", "admin"] as const satisfies readonly WorkspaceRole[];
const TRACKERS = ["owner", "admin", "member"] as const satisfies readonly WorkspaceRole[];
const OWNERS = ["owner"] as const satisfies readonly WorkspaceRole[];

/**
 * The permission matrix: which roles may perform each action. Owners manage billing-relevant
 * settings, admins manage members and projects, members track time, viewers read reports. This is
 * the single place a role is mapped to a capability (docs: `apps/docs/src/content/docs/guides/workspaces-and-roles.md`).
 */
export const PERMISSION_MATRIX: Readonly<Record<WorkspaceAction, readonly WorkspaceRole[]>> = {
  "workspace:read": ALL,
  "workspace:update": MANAGERS,
  "billing:manage": OWNERS,
  "workspace:delete": OWNERS,
  "members:read": ALL,
  "members:manage": MANAGERS,
  "owners:manage": OWNERS,
  "projects:manage": MANAGERS,
  "time:track": TRACKERS,
  "time:manage-others": MANAGERS,
  "reports:read": ALL,
};

/** Whether `role` may perform `action`. */
export function can(role: WorkspaceRole, action: WorkspaceAction): boolean {
  return PERMISSION_MATRIX[action].includes(role);
}

/** Throw tRPC `FORBIDDEN` unless `role` may perform `action`. */
export function assertCan(role: WorkspaceRole, action: WorkspaceAction): void {
  if (!can(role, action)) {
    throw new TRPCError({ code: "FORBIDDEN", message: `Not allowed: ${action}` });
  }
}

/**
 * Whether `actor` may give a member the role `to`, or change a member who has the role `from`
 * (pass `from: null` for an invitation). Only owners touch the owner role; admins manage
 * everyone else.
 */
export function canAssignRole(
  actor: WorkspaceRole,
  from: WorkspaceRole | null,
  to: WorkspaceRole,
): boolean {
  if (!can(actor, "members:manage")) return false;
  if (from === "owner" || to === "owner") return can(actor, "owners:manage");
  return true;
}

/**
 * A workspace procedure that also requires `action`. Every tenant-scoped router builds on this, so
 * the matrix is enforced by middleware before any resolver runs.
 *
 * ```ts
 * export const membersRouter = router({
 *   invite: permittedProcedure("members:manage").input(schema).mutation(...),
 * });
 * ```
 */
export function permittedProcedure(action: WorkspaceAction) {
  return workspaceProcedure.use(({ ctx, next }) => {
    assertCan(ctx.workspace.role, action);
    return next();
  });
}
