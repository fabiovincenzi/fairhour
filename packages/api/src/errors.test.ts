import { CoreError } from "@fairhour/core";
import {
  ConflictError,
  ConstraintViolationError,
  InvalidInvitationError,
  InvalidWorkspaceContextError,
  LastOwnerError,
  NotFoundError,
  ReferencedRowError,
} from "@fairhour/db";
import type { CoreErrorCode } from "@fairhour/core";
import { InvalidInputError, RuleExecutionError, TaxEngineError } from "@fairhour/tax-core";
import type { TaxEngineErrorCode } from "@fairhour/tax-core";
import { TRPCError } from "@trpc/server";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import type { MappedIssue } from "./errors";
import { toTRPCError } from "./errors";

class StubCoreError extends CoreError {
  override readonly name = "StubCoreError";

  constructor(readonly code: CoreErrorCode) {
    super(`stub core error ${code}`);
  }
}

class StubTaxError extends TaxEngineError {
  override readonly name = "StubTaxError";

  constructor(readonly code: TaxEngineErrorCode) {
    super(`stub tax error ${code}`);
  }
}

describe("toTRPCError", () => {
  it("keeps a TRPCError as it is", () => {
    const original = new TRPCError({ code: "UNAUTHORIZED", message: "nope" });

    expect(toTRPCError(original)).toBe(original);
  });

  it("maps a ZodError to a bad request with sanitized issues", () => {
    const parsed = z
      .object({ lines: z.array(z.object({ quantity: z.number() })) })
      .safeParse({ lines: [{ quantity: "two" }] });
    if (parsed.success) throw new Error("expected the parse to fail");

    const mapped = toTRPCError(parsed.error);

    expect(mapped).toMatchObject({ code: "BAD_REQUEST", message: "Invalid input" });
    const cause = mapped.cause as unknown as { name: string; issues: readonly MappedIssue[] };
    expect(cause.name).toBe("ZodError");
    expect(cause.issues[0]).toMatchObject({
      path: ["lines", 0, "quantity"],
      code: "invalid_type",
    });
  });

  it.each<[CoreErrorCode, TRPCError["code"]]>([
    ["invalid-instant", "BAD_REQUEST"],
    ["invalid-date", "BAD_REQUEST"],
    ["invalid-interval", "BAD_REQUEST"],
    ["invalid-time-zone", "BAD_REQUEST"],
    ["invalid-duration", "BAD_REQUEST"],
    ["entry-split", "BAD_REQUEST"],
    ["entry-merge", "BAD_REQUEST"],
    ["rate-currency-mismatch", "BAD_REQUEST"],
    ["invalid-billing-mode", "BAD_REQUEST"],
    ["invalid-budget", "BAD_REQUEST"],
    ["invalid-invoice-draft", "BAD_REQUEST"],
    ["missing-rate", "NOT_FOUND"],
    ["duplicate-exchange-rate", "CONFLICT"],
    ["missing-clock", "INTERNAL_SERVER_ERROR"],
  ])("maps the core error %s to %s", (code, expected) => {
    const mapped = toTRPCError(new StubCoreError(code));

    expect(mapped.code).toBe(expected);
    if (expected === "INTERNAL_SERVER_ERROR") {
      expect(mapped.message).toBe("Internal server error");
    } else {
      expect(mapped.message).toBe(`stub core error ${code}`);
    }
  });

  it.each<[TaxEngineErrorCode, TRPCError["code"]]>([
    ["invalid-input", "BAD_REQUEST"],
    ["invalid-config", "BAD_REQUEST"],
    ["invalid-options", "BAD_REQUEST"],
    ["unsupported-input", "BAD_REQUEST"],
    ["parameters-not-found", "BAD_REQUEST"],
    ["invalid-iso-date", "BAD_REQUEST"],
    ["rule-failed", "INTERNAL_SERVER_ERROR"],
    ["rule-contract-violated", "INTERNAL_SERVER_ERROR"],
    ["reconciliation-failed", "INTERNAL_SERVER_ERROR"],
    ["missing-message", "INTERNAL_SERVER_ERROR"],
    ["message-format", "INTERNAL_SERVER_ERROR"],
  ])("maps the tax error %s to %s", (code, expected) => {
    const mapped = toTRPCError(new StubTaxError(code));

    expect(mapped.code).toBe(expected);
    if (expected === "INTERNAL_SERVER_ERROR") {
      expect(mapped.message).toBe("Internal server error");
    } else {
      expect(mapped.message).toBe(`stub tax error ${code}`);
    }
  });

  it.each<[string, Error, TRPCError["code"]]>([
    ["not-found", new NotFoundError("client", "id"), "NOT_FOUND"],
    ["referenced-row", new ReferencedRowError(), "CONFLICT"],
    ["conflict", new ConflictError(), "CONFLICT"],
    ["last-owner", new LastOwnerError(), "CONFLICT"],
    ["constraint-violation", new ConstraintViolationError(), "BAD_REQUEST"],
    ["invalid-invitation", new InvalidInvitationError("expired"), "BAD_REQUEST"],
    [
      "invalid-workspace-context",
      new InvalidWorkspaceContextError(["workspaceId: invalid"]),
      "INTERNAL_SERVER_ERROR",
    ],
  ])("maps the repository error %s to %s", (_name, error, expected) => {
    const mapped = toTRPCError(error);

    expect(mapped.code).toBe(expected);
    if (expected === "INTERNAL_SERVER_ERROR") {
      expect(mapped.message).toBe("Internal server error");
      expect(mapped.message).not.toContain("workspaceId");
    } else {
      expect(mapped.message).toBe(error.message);
    }
  });

  it("does not leak the details of a pack bug", () => {
    const mapped = toTRPCError(new RuleExecutionError("rule-1", new Error("client VAT 123")));

    expect(mapped.code).toBe("INTERNAL_SERVER_ERROR");
    expect(mapped.message).toBe("Internal server error");
    expect(mapped.message).not.toContain("123");
  });

  it("maps invalid invoice input from the tax engine", () => {
    const mapped = toTRPCError(
      new InvalidInputError([{ path: ["lines", 0], code: "too_small", message: "at least 1" }]),
    );

    expect(mapped.code).toBe("BAD_REQUEST");
    expect(mapped.message).toContain("Invalid invoice input");
  });

  it("maps an unknown exception to a generic internal error", () => {
    const mapped = toTRPCError(new Error("connection string postgres://user:pass@host/db"));

    expect(mapped.code).toBe("INTERNAL_SERVER_ERROR");
    expect(mapped.message).toBe("Internal server error");
    expect(mapped.cause).toBeInstanceOf(Error);
  });

  it("maps a thrown non-error value to a generic internal error", () => {
    const mapped = toTRPCError("boom");

    expect(mapped.code).toBe("INTERNAL_SERVER_ERROR");
    expect(mapped.message).toBe("Internal server error");
    expect(mapped.cause).toBeInstanceOf(Error);
    expect(mapped.cause).toMatchObject({ message: "boom" });
  });
});
