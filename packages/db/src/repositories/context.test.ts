import { describe, expect, it } from "vitest";
import { assertWorkspaceContext, type WorkspaceContext } from "./context.ts";
import { InvalidWorkspaceContextError } from "./errors.ts";

const workspaceId = "00000000-0000-4000-8000-000000000001";
const membershipId = "00000000-0000-4000-8000-000000000002";

const context: WorkspaceContext = {
  workspaceId,
  userId: "user-1",
  membershipId,
  role: "member",
};

describe("assertWorkspaceContext", () => {
  it("returns a valid context unchanged", () => {
    expect(assertWorkspaceContext(context)).toEqual(context);
  });

  it("rejects an unknown role and names the field", () => {
    const error = (() => {
      try {
        assertWorkspaceContext({ ...context, role: "superuser" });
        return undefined;
      } catch (caught) {
        return caught;
      }
    })();

    expect(error).toBeInstanceOf(InvalidWorkspaceContextError);
    const invalid = error as InvalidWorkspaceContextError;
    expect(invalid.code).toBe("invalid-workspace-context");
    expect(invalid.issues.join("\n")).toMatch(/role/);
  });

  it("rejects malformed ids and empty user ids", () => {
    expect(() => assertWorkspaceContext({ ...context, workspaceId: "not-a-uuid" })).toThrow(
      InvalidWorkspaceContextError,
    );
    expect(() => assertWorkspaceContext({ ...context, membershipId: "not-a-uuid" })).toThrow(
      InvalidWorkspaceContextError,
    );
    expect(() => assertWorkspaceContext({ ...context, userId: "" })).toThrow(
      InvalidWorkspaceContextError,
    );
  });

  it("reports missing fields with their path", () => {
    const error = (() => {
      try {
        assertWorkspaceContext({});
        return undefined;
      } catch (caught) {
        return caught;
      }
    })();

    expect(error).toBeInstanceOf(InvalidWorkspaceContextError);
    const invalid = error as InvalidWorkspaceContextError;
    expect(invalid.issues).toEqual(expect.arrayContaining([expect.stringMatching(/^workspaceId/)]));
    expect(invalid.message).toContain("Invalid workspace context");
  });
});
