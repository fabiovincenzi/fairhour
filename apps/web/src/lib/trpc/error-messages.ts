import type { AppRouter } from "@fairhour/api";
import { isTRPCClientError } from "@trpc/client";
import type { TRPC_ERROR_CODE_KEY } from "@trpc/server";

/** Translation keys under the `errors` namespace of the web messages. */
export type TrpcErrorTranslationKey =
  | "badRequest"
  | "unauthorized"
  | "paymentRequired"
  | "forbidden"
  | "notFound"
  | "methodNotSupported"
  | "timeout"
  | "conflict"
  | "preconditionFailed"
  | "payloadTooLarge"
  | "unsupportedMediaType"
  | "unprocessableContent"
  | "preconditionRequired"
  | "tooManyRequests"
  | "clientClosedRequest"
  | "notImplemented"
  | "serviceUnavailable"
  | "internalServerError"
  | "network"
  | "unknown";

/**
 * Every tRPC error code, mapped to a localized message. The mapping is exhaustive: a new tRPC
 * code fails the type check until it has a message, and the raw server message is never shown.
 */
const CODE_MESSAGES = {
  PARSE_ERROR: "badRequest",
  BAD_REQUEST: "badRequest",
  INTERNAL_SERVER_ERROR: "internalServerError",
  NOT_IMPLEMENTED: "notImplemented",
  BAD_GATEWAY: "serviceUnavailable",
  SERVICE_UNAVAILABLE: "serviceUnavailable",
  GATEWAY_TIMEOUT: "timeout",
  UNAUTHORIZED: "unauthorized",
  PAYMENT_REQUIRED: "paymentRequired",
  FORBIDDEN: "forbidden",
  NOT_FOUND: "notFound",
  METHOD_NOT_SUPPORTED: "methodNotSupported",
  TIMEOUT: "timeout",
  CONFLICT: "conflict",
  PRECONDITION_FAILED: "preconditionFailed",
  PAYLOAD_TOO_LARGE: "payloadTooLarge",
  UNSUPPORTED_MEDIA_TYPE: "unsupportedMediaType",
  UNPROCESSABLE_CONTENT: "unprocessableContent",
  PRECONDITION_REQUIRED: "preconditionRequired",
  TOO_MANY_REQUESTS: "tooManyRequests",
  CLIENT_CLOSED_REQUEST: "clientClosedRequest",
} as const satisfies Record<TRPC_ERROR_CODE_KEY, TrpcErrorTranslationKey>;

/** The message key for a tRPC error code. */
export function messageKeyForCode(code: TRPC_ERROR_CODE_KEY): TrpcErrorTranslationKey {
  return CODE_MESSAGES[code];
}

/**
 * The message key for a caught error. A tRPC error uses its code; a transport failure (the
 * fetch never reached the server) is a network problem; anything else is unexpected. The raw
 * `Error.message` is deliberately ignored, because it can contain server details or user data.
 */
export function errorMessageKey(error: unknown): TrpcErrorTranslationKey {
  if (isTRPCClientError<AppRouter>(error)) {
    const code = error.data?.code;
    return code === undefined ? "network" : messageKeyForCode(code);
  }

  return "unknown";
}
