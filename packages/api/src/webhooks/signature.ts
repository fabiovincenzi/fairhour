import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Header carrying both the Unix timestamp and the HMAC of the request body:
 *
 * ```text
 * X-Fairhour-Signature: t=1760000000,v1=<hex HMAC-SHA256>
 * ```
 *
 * The signed message is the UTF-8 string `${timestamp}.${body}` (the same scheme as Stripe), so
 * the timestamp cannot be changed without invalidating the signature. A receiver must reject a
 * timestamp outside a short window (five minutes by default) and treat the delivery id in
 * `X-Fairhour-Delivery` as an idempotency key: together they stop a captured request from being
 * replayed successfully.
 */
export const WEBHOOK_SIGNATURE_HEADER = "x-fairhour-signature";
/** Redundant timestamp header, handy for logging before the signature is verified. */
export const WEBHOOK_TIMESTAMP_HEADER = "x-fairhour-timestamp";
/** Unique id of the delivery; use it to deduplicate retries and reject replays. */
export const WEBHOOK_DELIVERY_HEADER = "x-fairhour-delivery";
/** Event name, for example `time_entry.created`. */
export const WEBHOOK_EVENT_HEADER = "x-fairhour-event";

/** The default replay window. Keep it short; retries are much quicker than this. */
export const DEFAULT_SIGNATURE_TOLERANCE_SECONDS = 60 * 5;

export interface VerifyWebhookSignatureInput {
  /** The complete `X-Fairhour-Signature` header value. */
  readonly signature: string;
  /** The webhook signing secret, as shown once when it was created or rotated. */
  readonly secret: string;
  /** The exact raw request body that was signed, as a UTF-8 string. */
  readonly body: string;
  /** The current instant, injectable for tests. Defaults to now. */
  readonly now?: Date;
  /** How far the timestamp may be from `now`, in seconds. Defaults to five minutes. */
  readonly toleranceSeconds?: number;
}

/** The Unix timestamp of an instant, in whole seconds. */
export function unixTimestamp(at: Date): number {
  return Math.floor(at.getTime() / 1000);
}

/** The HMAC-SHA256 signature of `${timestamp}.${body}`, as lower-case hex. */
export function computeWebhookSignature(secret: string, timestamp: number, body: string): string {
  return createHmac("sha256", secret).update(`${timestamp}.${body}`, "utf8").digest("hex");
}

/** Build the value of the `X-Fairhour-Signature` header for a request. */
export function signWebhookPayload(secret: string, timestamp: number, body: string): string {
  return `t=${timestamp},v1=${computeWebhookSignature(secret, timestamp, body)}`;
}

interface ParsedSignature {
  readonly timestamp: number;
  readonly signature: string;
}

function parseSignatureHeader(header: string): ParsedSignature | null {
  let timestamp: number | null = null;
  let signature: string | null = null;

  for (const part of header.split(",")) {
    const separator = part.indexOf("=");
    if (separator === -1) return null;
    const key = part.slice(0, separator).trim();
    const value = part.slice(separator + 1).trim();
    if (key === "t") {
      if (timestamp !== null || !/^\d+$/.test(value)) return null;
      timestamp = Number(value);
    } else if (key === "v1") {
      if (signature !== null) return null;
      signature = value;
    } else {
      return null;
    }
  }

  if (timestamp === null || signature === null || signature === "") return null;
  return { timestamp, signature };
}

function safeEqualHex(left: string, right: string): boolean {
  if (!/^[0-9a-f]+$/i.test(left) || !/^[0-9a-f]+$/i.test(right)) return false;
  const leftBytes = Buffer.from(left, "hex");
  const rightBytes = Buffer.from(right, "hex");
  return leftBytes.length === rightBytes.length && timingSafeEqual(leftBytes, rightBytes);
}

/**
 * Verify a delivery signature. Returns false for a malformed header, a timestamp outside the
 * replay window (past or future), or a wrong signature. Callers should also reject a repeated
 * `X-Fairhour-Delivery` id for the same event, even when the timestamp is still fresh.
 */
export function verifyWebhookSignature({
  signature,
  secret,
  body,
  now = new Date(),
  toleranceSeconds = DEFAULT_SIGNATURE_TOLERANCE_SECONDS,
}: VerifyWebhookSignatureInput): boolean {
  const parsed = parseSignatureHeader(signature);
  if (parsed === null) return false;

  const window = Math.max(0, toleranceSeconds);
  if (Math.abs(unixTimestamp(now) - parsed.timestamp) > window) return false;

  return safeEqualHex(parsed.signature, computeWebhookSignature(secret, parsed.timestamp, body));
}
