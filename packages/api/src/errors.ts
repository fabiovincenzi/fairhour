import { CoreError } from "@fairhour/core";
import type { CoreErrorCode } from "@fairhour/core";
import { RepositoryError } from "@fairhour/db";
import type { RepositoryErrorCode } from "@fairhour/db";
import { TaxEngineError } from "@fairhour/tax-core";
import type { TaxEngineErrorCode } from "@fairhour/tax-core";
import { TRPCError } from "@trpc/server";
import { ZodError } from "zod";

/** A zod issue stripped to its path, code and message (no received values, no PII). */
export interface MappedIssue {
  readonly path: readonly (string | number)[];
  readonly code: string;
  readonly message: string;
}

function mapIssues(error: ZodError): readonly MappedIssue[] {
  return error.issues.map((issue) => ({
    path: issue.path.map((segment) => (typeof segment === "number" ? segment : String(segment))),
    code: issue.code,
    message: issue.message,
  }));
}

/** How a `@fairhour/core` error code reaches HTTP. */
function coreErrorCode(code: CoreErrorCode): TRPCError["code"] {
  switch (code) {
    case "invalid-instant":
    case "invalid-date":
    case "invalid-interval":
    case "invalid-time-zone":
    case "invalid-duration":
    case "entry-split":
    case "entry-merge":
    case "rate-currency-mismatch":
    case "invalid-billing-mode":
    case "invalid-budget":
    case "invalid-invoice-draft":
      return "BAD_REQUEST";
    case "missing-rate":
      return "NOT_FOUND";
    case "duplicate-exchange-rate":
      return "CONFLICT";
    case "missing-clock":
      return "INTERNAL_SERVER_ERROR";
  }
}

/** How a `@fairhour/db` repository error reaches HTTP. */
function repositoryErrorCode(code: RepositoryErrorCode): TRPCError["code"] {
  switch (code) {
    case "not-found":
      return "NOT_FOUND";
    case "referenced-row":
    case "conflict":
    case "last-owner":
      return "CONFLICT";
    case "constraint-violation":
    case "invalid-invitation":
      return "BAD_REQUEST";
    case "invalid-workspace-context":
      return "INTERNAL_SERVER_ERROR";
  }
}

/** How a `@fairhour/tax-core` error reaches HTTP. */
function taxErrorCode(code: TaxEngineErrorCode): TRPCError["code"] {
  switch (code) {
    case "invalid-input":
    case "invalid-config":
    case "invalid-options":
    case "unsupported-input":
    case "parameters-not-found":
    case "invalid-iso-date":
      return "BAD_REQUEST";
    case "rule-failed":
    case "rule-contract-violated":
    case "reconciliation-failed":
    case "missing-message":
    case "message-format":
      return "INTERNAL_SERVER_ERROR";
  }
}

const INTERNAL_MESSAGE = "Internal server error";

/**
 * Map a thrown value to a `TRPCError`. Expected domain failures keep their message for the caller;
 * a pack bug (a failed rule, a broken reconciliation) or any unknown exception becomes a generic
 * 500, so internal details and user data never reach the client.
 */
export function toTRPCError(error: unknown): TRPCError {
  if (error instanceof TRPCError) {
    // tRPC wraps a thrown non-TRPCError in INTERNAL_SERVER_ERROR and keeps the original as
    // `cause` before middleware sees it. Unwrap it so a domain error still gets its own code and
    // an unknown exception still gets the generic message.
    if (error.code === "INTERNAL_SERVER_ERROR" && error.cause !== undefined) {
      return toTRPCError(error.cause);
    }
    return error;
  }

  if (error instanceof ZodError) {
    return new TRPCError({
      code: "BAD_REQUEST",
      message: "Invalid input",
      cause: { name: error.name, issues: mapIssues(error) },
    });
  }

  if (error instanceof RepositoryError) {
    const code = repositoryErrorCode(error.code);
    return new TRPCError({
      code,
      message: code === "INTERNAL_SERVER_ERROR" ? INTERNAL_MESSAGE : error.message,
      cause: { name: error.name, repositoryErrorCode: error.code },
    });
  }

  if (error instanceof TaxEngineError) {
    const code = taxErrorCode(error.code);
    return new TRPCError({
      code,
      message: code === "INTERNAL_SERVER_ERROR" ? INTERNAL_MESSAGE : error.message,
      cause: { name: error.name, taxErrorCode: error.code },
    });
  }

  if (error instanceof CoreError) {
    const code = coreErrorCode(error.code);
    return new TRPCError({
      code,
      message: code === "INTERNAL_SERVER_ERROR" ? INTERNAL_MESSAGE : error.message,
      cause: { name: error.name, coreErrorCode: error.code },
    });
  }

  return new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: INTERNAL_MESSAGE, cause: error });
}
