import type { Queryable } from "@fairhour/db";
import { describe, expect, it } from "vitest";
import type { Context, WorkspaceRole } from "./context";
import { createLogger } from "./logger";
import {
  assertCan,
  can,
  canAssignRole,
  PERMISSION_MATRIX,
  permittedProcedure,
  WORKSPACE_ACTIONS,
  type WorkspaceAction,
} from "./permissions";
import { createCallerFactory, router } from "./trpc";

const ROLES = ["owner", "admin", "member", "viewer"] as const satisfies readonly WorkspaceRole[];

/**
 * The expected matrix, written out independently of `PERMISSION_MATRIX` so a change to the
 * implementation has to be mirrored here on purpose.
 */
const EXPECTED: Record<WorkspaceAction, Record<WorkspaceRole, boolean>> = {
  "workspace:read": { owner: true, admin: true, member: true, viewer: true },
  "workspace:update": { owner: true, admin: true, member: false, viewer: false },
  "billing:manage": { owner: true, admin: false, member: false, viewer: false },
  "workspace:delete": { owner: true, admin: false, member: false, viewer: false },
  "members:read": { owner: true, admin: true, member: true, viewer: true },
  "members:manage": { owner: true, admin: true, member: false, viewer: false },
  "owners:manage": { owner: true, admin: false, member: false, viewer: false },
  "projects:manage": { owner: true, admin: true, member: false, viewer: false },
  "time:track": { owner: true, admin: true, member: true, viewer: false },
  "time:manage-others": { owner: true, admin: true, member: false, viewer: false },
  "reports:read": { owner: true, admin: true, member: true, viewer: true },
};

const combinations = WORKSPACE_ACTIONS.flatMap((action) =>
  ROLES.map((role) => ({ action, role, allowed: EXPECTED[action][role] })),
);

const logger = createLogger({ level: "silent" });
const db = {} as Queryable;
const session = { id: "session-1", userId: "user-1", expiresAt: new Date("2026-12-01") };

function contextFor(role: WorkspaceRole): Context {
  return { session, workspace: { id: "workspace-1", membershipId: "m-1", role }, logger, db };
}

const guardedRouter = router(
  Object.fromEntries(
    WORKSPACE_ACTIONS.map((action) => [action, permittedProcedure(action).query(() => "ok")]),
  ),
);
const createCaller = createCallerFactory(guardedRouter);

async function callAs(role: WorkspaceRole, action: WorkspaceAction): Promise<unknown> {
  const caller = createCaller(contextFor(role)) as unknown as Record<
    WorkspaceAction,
    () => Promise<unknown>
  >;
  return caller[action]();
}

describe("PERMISSION_MATRIX", () => {
  it("covers every action and nothing else", () => {
    expect(Object.keys(PERMISSION_MATRIX).sort()).toEqual([...WORKSPACE_ACTIONS].sort());
    expect(Object.keys(EXPECTED).sort()).toEqual([...WORKSPACE_ACTIONS].sort());
  });

  it("gives owners every action", () => {
    for (const action of WORKSPACE_ACTIONS) expect(can("owner", action)).toBe(true);
  });

  it("never gives a role an action that a more privileged role lacks", () => {
    for (const action of WORKSPACE_ACTIONS) {
      const allowed = ROLES.map((role) => can(role, action));
      // ROLES is ordered from most to least privileged: once false, always false.
      expect(allowed).toEqual([...allowed].sort((a, b) => Number(b) - Number(a)));
    }
  });
});

describe("can / assertCan", () => {
  it.each(combinations)("$role → $action: $allowed", ({ action, role, allowed }) => {
    expect(can(role, action)).toBe(allowed);
    if (allowed) {
      expect(() => {
        assertCan(role, action);
      }).not.toThrow();
    } else {
      expect(() => {
        assertCan(role, action);
      }).toThrow(expect.objectContaining({ code: "FORBIDDEN" }));
    }
  });
});

describe("permittedProcedure", () => {
  it.each(combinations)(
    "enforces $action for $role through middleware",
    async ({ action, role, allowed }) => {
      if (allowed) {
        await expect(callAs(role, action)).resolves.toBe("ok");
      } else {
        await expect(callAs(role, action)).rejects.toMatchObject({ code: "FORBIDDEN" });
      }
    },
  );

  it("rejects an anonymous caller before the role check", async () => {
    const caller = createCaller({
      session: null,
      workspace: null,
      logger,
      db,
    }) as unknown as Record<WorkspaceAction, () => Promise<unknown>>;
    await expect(caller["workspace:read"]()).rejects.toMatchObject({ code: "UNAUTHORIZED" });
  });

  it("rejects a session without a workspace", async () => {
    const caller = createCaller({ session, workspace: null, logger, db }) as unknown as Record<
      WorkspaceAction,
      () => Promise<unknown>
    >;
    await expect(caller["workspace:read"]()).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});

describe("canAssignRole", () => {
  const cases: readonly [WorkspaceRole, WorkspaceRole | null, WorkspaceRole, boolean][] = [
    ["owner", null, "owner", true],
    ["owner", "owner", "admin", true],
    ["owner", "member", "admin", true],
    ["admin", null, "member", true],
    ["admin", null, "admin", true],
    ["admin", "viewer", "member", true],
    ["admin", null, "owner", false],
    ["admin", "owner", "admin", false],
    ["admin", "member", "owner", false],
    ["member", null, "viewer", false],
    ["member", "viewer", "member", false],
    ["viewer", null, "viewer", false],
  ];

  it.each(cases)("%s changing %s → %s: %s", (actor, from, to, expected) => {
    expect(canAssignRole(actor, from, to)).toBe(expected);
  });
});
