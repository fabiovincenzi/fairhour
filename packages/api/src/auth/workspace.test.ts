import type { Database } from "@fairhour/db";
import { describe, expect, it, vi } from "vitest";
import { createWorkspaceLookup } from "./workspace";

const workspaceId = "00000000-0000-4000-8000-000000000001";

function fakeDatabase(rows: unknown[]) {
  const limit = vi.fn(() => Promise.resolve(rows));
  const orderBy = vi.fn(() => ({ limit }));
  const where = vi.fn(() => ({ orderBy }));
  const innerJoin = vi.fn(() => ({ where }));
  const from = vi.fn(() => ({ innerJoin }));
  const select = vi.fn(() => ({ from }));
  const db = { select } as unknown as Database;
  return { db, select, where };
}

describe("createWorkspaceLookup", () => {
  it("returns the user's workspace with its role", async () => {
    const { db, where } = fakeDatabase([{ id: workspaceId, role: "admin" }]);
    const lookup = createWorkspaceLookup(db);

    await expect(lookup.findForUser("user-1")).resolves.toEqual({
      id: workspaceId,
      role: "admin",
    });
    expect(where).toHaveBeenCalledTimes(1);
  });

  it("filters by the requested workspace when one is given", async () => {
    const { db, where } = fakeDatabase([{ id: workspaceId, role: "viewer" }]);
    const lookup = createWorkspaceLookup(db);

    await expect(lookup.findForUser("user-1", workspaceId)).resolves.toEqual({
      id: workspaceId,
      role: "viewer",
    });
    expect(where).toHaveBeenCalledTimes(1);
  });

  it("returns null when the user has no matching membership", async () => {
    const { db } = fakeDatabase([]);
    const lookup = createWorkspaceLookup(db);

    await expect(lookup.findForUser("user-1")).resolves.toBeNull();
  });

  it("rejects a role that is not in the permission matrix", async () => {
    const { db } = fakeDatabase([{ id: workspaceId, role: "superuser" }]);
    const lookup = createWorkspaceLookup(db);

    await expect(lookup.findForUser("user-1")).rejects.toThrow();
  });
});
