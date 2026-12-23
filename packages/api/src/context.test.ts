import type { Queryable } from "@fairhour/db";
import { describe, expect, it, vi } from "vitest";
import type { ResolvedRequest, SessionResolver } from "./context";
import type { GdprService } from "./gdpr/service";
import { createContext } from "./context";
import { createLogger } from "./logger";

const logger = createLogger({ level: "silent" });
const db = {} as Queryable;
const request = new Request("https://fairhour.example.com/api/trpc");

function resolverReturning(resolved: ResolvedRequest): SessionResolver {
  return { resolve: vi.fn(() => Promise.resolve(resolved)) };
}

describe("createContext", () => {
  it("returns the session and workspace resolved from the request", async () => {
    const session = {
      id: "session-1",
      userId: "user-1",
      expiresAt: new Date("2026-12-01T00:00:00.000Z"),
    };
    const workspace = { id: "workspace-1", membershipId: "membership-1", role: "member" } as const;
    const resolve = vi.fn(() => Promise.resolve({ session, workspace }));
    const resolver: SessionResolver = { resolve };

    await expect(createContext({ request, resolver, logger, db })).resolves.toEqual({
      session,
      workspace,
      logger,
      db,
    });
    expect(resolve).toHaveBeenCalledWith(request);
  });

  it("passes the wired GDPR service to procedures", async () => {
    const resolver = resolverReturning({ session: null, workspace: null });
    const gdprService: GdprService = {
      exportData: () => Promise.resolve(null),
      deleteAccount: () => Promise.resolve(null),
    };

    await expect(createContext({ request, resolver, logger, gdprService, db })).resolves.toEqual({
      session: null,
      workspace: null,
      logger,
      gdprService,
      db,
    });
  });

  it("passes the share link secret to procedures", async () => {
    const resolver = resolverReturning({ session: null, workspace: null });

    await expect(
      createContext({ request, resolver, logger, shareLinkSecret: "s".repeat(32), db }),
    ).resolves.toMatchObject({ shareLinkSecret: "s".repeat(32) });
  });

  it("passes the demo mode flag to procedures", async () => {
    const resolver = resolverReturning({ session: null, workspace: null });

    await expect(
      createContext({ request, resolver, logger, demoMode: true, db }),
    ).resolves.toMatchObject({ demoMode: true });
  });

  it("returns nulls for anonymous requests", async () => {
    const resolver = resolverReturning({ session: null, workspace: null });

    await expect(createContext({ request, resolver, logger, db })).resolves.toEqual({
      session: null,
      workspace: null,
      logger,
      db,
    });
  });

  it("rejects a workspace without a session", async () => {
    const resolver = resolverReturning({
      session: null,
      workspace: { id: "workspace-1", membershipId: "membership-1", role: "owner" },
    });

    await expect(createContext({ request, resolver, logger, db })).rejects.toThrow(
      "SessionResolver returned a workspace without a session",
    );
  });

  it("propagates resolver failures", async () => {
    const failure = new Error("database unavailable");
    const resolver: SessionResolver = { resolve: vi.fn(() => Promise.reject(failure)) };

    await expect(createContext({ request, resolver, logger, db })).rejects.toBe(failure);
  });
});
