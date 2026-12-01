import { describe, expect, it, vi } from "vitest";
import type { AuthSessionReader } from "./resolver";
import { createSessionResolver } from "./resolver";
import { WORKSPACE_HEADER, type WorkspaceLookup } from "./workspace";

const expiresAt = new Date("2026-12-02T00:00:00.000Z");

function session(id = "session-1", userId = "user-1") {
  return { session: { id, userId, expiresAt } };
}

describe("createSessionResolver", () => {
  it("returns nulls for anonymous requests and does not look up a workspace", async () => {
    const getSession = vi.fn(() => Promise.resolve(null));
    const auth: AuthSessionReader = { api: { getSession } };
    const findForUser = vi.fn<WorkspaceLookup["findForUser"]>();
    const resolver = createSessionResolver({ auth, workspaces: { findForUser } });

    await expect(resolver.resolve(new Request("https://fairhour.example.com"))).resolves.toEqual({
      session: null,
      workspace: null,
    });
    expect(findForUser).not.toHaveBeenCalled();
  });

  it("maps the Better Auth session to the API context", async () => {
    const auth: AuthSessionReader = { api: { getSession: () => Promise.resolve(session()) } };
    const findForUser = vi.fn<WorkspaceLookup["findForUser"]>(() =>
      Promise.resolve({ id: "workspace-1", role: "member" }),
    );
    const resolver = createSessionResolver({ auth, workspaces: { findForUser } });

    await expect(resolver.resolve(new Request("https://fairhour.example.com"))).resolves.toEqual({
      session: { id: "session-1", userId: "user-1", expiresAt },
      workspace: { id: "workspace-1", role: "member" },
    });
    expect(findForUser).toHaveBeenCalledWith("user-1", undefined);
  });

  it("passes the requested workspace header through to the lookup", async () => {
    const auth: AuthSessionReader = { api: { getSession: () => Promise.resolve(session()) } };
    const findForUser = vi.fn<WorkspaceLookup["findForUser"]>(() => Promise.resolve(null));
    const resolver = createSessionResolver({ auth, workspaces: { findForUser } });

    const result = await resolver.resolve(
      new Request("https://fairhour.example.com", {
        headers: { [WORKSPACE_HEADER]: "00000000-0000-4000-8000-000000000001" },
      }),
    );

    expect(result).toEqual({
      session: { id: "session-1", userId: "user-1", expiresAt },
      workspace: null,
    });
    expect(findForUser).toHaveBeenCalledWith("user-1", "00000000-0000-4000-8000-000000000001");
  });

  it("accepts an ISO string expiry from the auth layer", async () => {
    const auth: AuthSessionReader = {
      api: {
        getSession: () =>
          Promise.resolve({
            session: { id: "session-1", userId: "user-1", expiresAt: expiresAt.toISOString() },
          }),
      },
    };
    const findForUser = vi.fn<WorkspaceLookup["findForUser"]>(() => Promise.resolve(null));
    const resolver = createSessionResolver({ auth, workspaces: { findForUser } });

    await expect(resolver.resolve(new Request("https://fairhour.example.com"))).resolves.toEqual({
      session: { id: "session-1", userId: "user-1", expiresAt },
      workspace: null,
    });
  });

  it("propagates lookup failures", async () => {
    const failure = new Error("database unavailable");
    const auth: AuthSessionReader = { api: { getSession: () => Promise.resolve(session()) } };
    const findForUser = vi.fn<WorkspaceLookup["findForUser"]>(() => Promise.reject(failure));
    const resolver = createSessionResolver({ auth, workspaces: { findForUser } });

    await expect(resolver.resolve(new Request("https://fairhour.example.com"))).rejects.toBe(
      failure,
    );
  });
});
