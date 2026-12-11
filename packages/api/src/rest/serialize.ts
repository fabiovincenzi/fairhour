import {
  decimalToString,
  isDecimal,
  isMoney,
  isPrice,
  moneyToJson,
  priceToJson,
} from "@fairhour/money";
import * as z from "zod";

/** The page envelope every collection endpoint returns. */
export interface PageDto {
  readonly items: readonly unknown[];
  readonly nextCursor: string | null;
}

/** Default and maximum page sizes of every collection endpoint (design 10.1). */
export const DEFAULT_PAGE_SIZE = 50;
export const MAX_PAGE_SIZE = 200;

/** A cursor that only this server can produce; opaque to clients. */
const cursorSchema = z.object({
  startedAt: z.string().min(1),
  id: z.uuid(),
});

/** Encode a keyset cursor for a `(startedAt, id)` ordering as unpadded base64url. */
export function encodeCursor(startedAt: string, id: string): string {
  return Buffer.from(JSON.stringify({ startedAt, id }), "utf8").toString("base64url");
}

/** Decode a cursor from {@link encodeCursor}; malformed cursors become a 400 problem. */
export function decodeCursor(cursor: string): { readonly startedAt: string; readonly id: string } {
  let decoded: unknown;
  try {
    decoded = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8"));
  } catch {
    throw new Error("The cursor is not valid base64url JSON");
  }
  const result = cursorSchema.safeParse(decoded);
  if (!result.success) throw new Error("The cursor does not match the API schema");
  return result.data;
}

/** Turn a repository page into the REST envelope, converting domain values to JSON. */
export function toPageDto(page: {
  readonly items: readonly unknown[];
  readonly nextCursor: string | null;
}): PageDto {
  return {
    items: page.items.map((item) => toJsonValue(item)),
    nextCursor: page.nextCursor,
  };
}

function isPlainObject(value: unknown): value is Readonly<Record<string, unknown>> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const prototype: unknown = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

/**
 * Convert a domain value (a repository row, a computation) to its JSON form: `Money` becomes
 * `{ amount, currency }`, `Price` the same, `Decimal` a string, `bigint` a string (never a JSON
 * number), `Date` an ISO instant, and nested arrays and plain objects recurse. A value that is
 * already JSON passes through unchanged.
 */
export function toJsonValue(value: unknown): unknown {
  if (value === null || value === undefined) return value;
  if (typeof value === "bigint") return value.toString();
  if (value instanceof Date) return value.toISOString();
  if (isMoney(value)) return moneyToJson(value);
  if (isPrice(value)) return priceToJson(value);
  if (isDecimal(value)) return decimalToString(value);
  if (Array.isArray(value)) return value.map((item) => toJsonValue(item));
  if (isPlainObject(value)) {
    const result: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value)) {
      if (item !== undefined) result[key] = toJsonValue(item);
    }
    return result;
  }
  return value;
}
