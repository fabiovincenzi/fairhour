import type { AppRouter } from "@fairhour/api";
import { isTRPCClientError, TRPCClientError } from "@trpc/client";
import type { TRPC_ERROR_CODE_KEY } from "@trpc/server";
import { TRPC_ERROR_CODES_BY_KEY } from "@trpc/server/rpc";
import { describe, expect, it } from "vitest";

import { errorMessageKey, messageKeyForCode } from "./error-messages";

const codes = Object.keys(TRPC_ERROR_CODES_BY_KEY) as TRPC_ERROR_CODE_KEY[];

describe("messageKeyForCode", () => {
  it("maps every tRPC error code to a camel-cased translation key", () => {
    for (const code of codes) {
      expect(messageKeyForCode(code)).toMatch(/^[a-z][A-Za-z]*$/);
    }
  });

  it("maps a missing resource and a server failure to their specific messages", () => {
    expect(messageKeyForCode("NOT_FOUND")).toBe("notFound");
    expect(messageKeyForCode("INTERNAL_SERVER_ERROR")).toBe("internalServerError");
  });
});

describe("errorMessageKey", () => {
  it("uses the tRPC code instead of the raw server message", () => {
    const error = TRPCClientError.from<AppRouter>({
      error: {
        message: "client VAT 123 is a secret",
        code: -32004,
        data: { code: "NOT_FOUND", httpStatus: 404, path: "health", stack: "" },
      },
    });

    expect(error.message).toContain("secret");
    expect(errorMessageKey(error)).toBe("notFound");
  });

  it("treats a tRPC error without a server response as a network failure", () => {
    const error = TRPCClientError.from<AppRouter>(new Error("fetch failed"));

    expect(isTRPCClientError(error)).toBe(true);
    expect(errorMessageKey(error)).toBe("network");
  });

  it("falls back to an unknown message for anything that is not a tRPC error", () => {
    expect(errorMessageKey(new Error("raw internal detail"))).toBe("unknown");
    expect(errorMessageKey(null)).toBe("unknown");
    expect(errorMessageKey({ message: "not an error" })).toBe("unknown");
  });
});
