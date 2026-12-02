import { describe, expect, it, vi } from "vitest";
import { createSessionResolver, type SessionLookup } from "./session-resolver";

const request = new Request("https://fairhour.example.com/api/trpc");

describe("createSessionResolver", () => {
  it("returns an anonymous request when the lookup finds no session", async () => {
    const lookup: SessionLookup = vi.fn(() => Promise.resolve(null));
    const resolver = createSessionResolver(lookup);

    await expect(resolver.resolve(request)).resolves.toEqual({ session: null, workspace: null });
    expect(lookup).toHaveBeenCalledWith(request.headers);
  });

  it("maps the session and leaves the workspace null", async () => {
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
