import { describe, expect, it, vi } from "vitest";
import {
  createSessionResolver,
  preferredWorkspaceId,
  WORKSPACE_COOKIE,
  WORKSPACE_HEADER,
  type SessionLookup,
  type WorkspaceLookup,
} from "./session-resolver";

const request = new Request("https://fairhour.example.com/api/trpc");

describe("createSessionResolver", () => {
  it("returns an anonymous request when the lookup finds no session", async () => {
    const lookup: SessionLookup = vi.fn(() => Promise.resolve(null));
    const resolver = createSessionResolver(lookup);

    await expect(resolver.resolve(request)).resolves.toEqual({ session: null, workspace: null });
    expect(lookup).toHaveBeenCalledWith(request.headers);
  });

  it("maps the session and leaves the workspace null without a workspace lookup", async () => {
    const expiresAt = new Date("2026-12-01T00:00:00.000Z");
    const lookup: SessionLookup = vi.fn(() =>
      Promise.resolve({ id: "session-1", userId: "user-1", expiresAt }),
    );
    const resolver = createSessionResolver(lookup);

    await expect(resolver.resolve(request)).resolves.toEqual({
      session: { id: "session-1", userId: "user-1", expiresAt },
      workspace: null,
    });
  });

  it("propagates lookup failures", async () => {
    const failure = new Error("database unavailable");
    const lookup: SessionLookup = vi.fn(() => Promise.reject(failure));
    const resolver = createSessionResolver(lookup);

    await expect(resolver.resolve(request)).rejects.toBe(failure);
  });
});

describe("createSessionResolver with a workspace lookup", () => {
  const expiresAt = new Date("2026-12-01T00:00:00.000Z");
  const lookup: SessionLookup = () =>
    Promise.resolve({ id: "session-1", userId: "user-1", expiresAt });
  const workspace = { id: "workspace-1", membershipId: "membership-1", role: "admin" } as const;

  it("resolves the workspace from the header, which wins over the cookie", async () => {
    const workspaceLookup: WorkspaceLookup = vi.fn(() => Promise.resolve(workspace));
    const resolver = createSessionResolver(lookup, workspaceLookup);
    const withHeader = new Request("https://fairhour.example.com/api/trpc", {
      headers: { [WORKSPACE_HEADER]: "ws-header", cookie: `${WORKSPACE_COOKIE}=ws-cookie` },
    });

    await expect(resolver.resolve(withHeader)).resolves.toEqual({
      session: { id: "session-1", userId: "user-1", expiresAt },
      workspace,
    });
    expect(workspaceLookup).toHaveBeenCalledWith("user-1", "ws-header");
  });

  it("passes no preference when the request names no workspace", async () => {
    const workspaceLookup: WorkspaceLookup = vi.fn(() => Promise.resolve(null));
    const resolver = createSessionResolver(lookup, workspaceLookup);

    await expect(resolver.resolve(request)).resolves.toMatchObject({ workspace: null });
    expect(workspaceLookup).toHaveBeenCalledWith("user-1", null);
  });

  it("does not look up a workspace for an anonymous request", async () => {
    const workspaceLookup: WorkspaceLookup = vi.fn(() => Promise.resolve(workspace));
    const resolver = createSessionResolver(() => Promise.resolve(null), workspaceLookup);

    await expect(resolver.resolve(request)).resolves.toEqual({ session: null, workspace: null });
    expect(workspaceLookup).not.toHaveBeenCalled();
  });
});

describe("preferredWorkspaceId", () => {
  it.each([
    [{}, null],
    [{ [WORKSPACE_HEADER]: "  ws-1 " }, "ws-1"],
    [{ [WORKSPACE_HEADER]: "" }, null],
    [{ cookie: `a=b; ${WORKSPACE_COOKIE}=ws%2D2; c=d` }, "ws-2"],
    [{ cookie: `${WORKSPACE_COOKIE}=` }, null],
    [{ cookie: `${WORKSPACE_COOKIE}=%E0%A4%A` }, null],
    [{ cookie: "malformed; other=1" }, null],
  ])("reads %j as %s", (headers, expected) => {
    expect(preferredWorkspaceId(new Headers(headers))).toBe(expected);
  });
});
