import { PostgresError } from "postgres";
import { describe, expect, it } from "vitest";
import { ConflictError, InvalidInvitationError, LastOwnerError } from "./errors.ts";
import { guardQuery } from "./guard.ts";
import { hashInvitationToken, normalizeEmail, slugify } from "./workspaces.ts";

describe("guardQuery", () => {
  it("returns the result of a successful query", async () => {
    await expect(guardQuery(() => Promise.resolve(42))).resolves.toBe(42);
  });

  it("maps a Postgres error nested in a Drizzle error", async () => {
    const driver = new PostgresError({ code: "23505", table_name: "workspaces" });
    const wrapped = new Error("Failed query", { cause: driver });
    await expect(guardQuery(() => Promise.reject(wrapped))).rejects.toBeInstanceOf(ConflictError);
  });

  it("rethrows an unknown error unchanged", async () => {
    const unknown = new Error("boom");
    await expect(guardQuery(() => Promise.reject(unknown))).rejects.toBe(unknown);
    await expect(guardQuery(() => Promise.reject(new Error("a", { cause: "b" })))).rejects.toThrow(
      "a",
    );
  });
});

describe("workspace errors", () => {
  it("LastOwnerError has a stable name and code", () => {
    const error = new LastOwnerError();
    expect(error).toMatchObject({ name: "LastOwnerError", code: "last-owner" });
  });

  it.each(["unknown", "expired", "email-mismatch"] as const)(
    "InvalidInvitationError(%s) names the problem, not the token",
    (problem) => {
      const error = new InvalidInvitationError(problem);
      expect(error).toMatchObject({
        name: "InvalidInvitationError",
        code: "invalid-invitation",
        problem,
      });
      expect(error.message).toContain(problem);
    },
  );
});

describe("workspace helpers", () => {
  it("hashes a token as SHA-256 hex", () => {
    expect(hashInvitationToken("abc")).toBe(
      "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    );
  });

  it("normalizes emails", () => {
    expect(normalizeEmail("  Ada@Example.COM ")).toBe("ada@example.com");
  });

  it("slugifies names", () => {
    expect(slugify("Studio Rossi")).toBe("studio-rossi");
    expect(slugify("!!")).toBe("workspace");
  });
});
