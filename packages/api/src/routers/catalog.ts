import { forWorkspace, type WorkspaceScope } from "@fairhour/db";
import { decimalToString, moneyToJson } from "@fairhour/money";
import type { Decimal, Money } from "@fairhour/money";
import { currencyCodeSchema, decimalStringSchema } from "@fairhour/money/zod";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import type { Context } from "../context";

/** Input of a procedure that acts on one row. */
export const idInput = z.object({ id: z.uuid() }).strict();

/** Listing options shared by the catalog routers. */
export const listInputFields = {
  limit: z.number().int().min(1).max(200).optional(),
  cursor: z.string().min(1).optional(),
  includeArchived: z.boolean().optional(),
};

/** A page returned by a listing; the cursor is null on the last page. */
export function pageOutput<T extends z.ZodType>(item: T) {
  return z.object({ items: z.array(item), nextCursor: z.string().nullable() });
}

/** JSON form of a `Money` in a response: never a number and never a `bigint`. */
export const moneyDtoSchema = z
  .object({ amount: decimalStringSchema, currency: currencyCodeSchema })
  .strict();

/** JSON form of a `Decimal` in a response: the exact decimal string. */
export const decimalDtoSchema = decimalStringSchema;

/** Server-owned audit columns, as the repositories return them. */
export const auditDtoFields = {
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  createdBy: z.string().nullable(),
  updatedBy: z.string().nullable(),
};

/** Server-owned archive columns, as the repositories return them. */
export const archiveDtoFields = {
  archivedAt: z.iso.datetime().nullable(),
  archivedBy: z.string().nullable(),
};

/** Encode an optional `Money` for a response. */
export function toMoneyDto(value: Money | null): ReturnType<typeof moneyToJson> | null {
  return value === null ? null : moneyToJson(value);
}

/** Encode an optional `Decimal` for a response. */
export function toDecimalDto(value: Decimal | null): string | null {
  return value === null ? null : decimalToString(value);
}

/** A value with the explicit-`undefined` optional properties removed (for `exactOptionalPropertyTypes`). */
type Defined<T> = {
  [K in keyof T as undefined extends T[K] ? never : K]: T[K];
} & {
  [K in keyof T as undefined extends T[K] ? K : never]?: Exclude<T[K], undefined>;
};

/** Drop optional properties that are explicitly `undefined`, as zod inputs produce them. */
export function compact<T extends object>(value: T): Defined<T> {
  return Object.fromEntries(
    Object.entries(value).filter(([, item]) => item !== undefined),
  ) as Defined<T>;
}

/**
 * The workspace-scoped repositories for the request. The context carries the database from the
 * wiring layer, and the identity always comes from the validated session and membership.
 */
export function workspaceScope(ctx: Pick<Context, "session" | "workspace" | "db">): WorkspaceScope {
  if (ctx.session === null || ctx.workspace === null) {
    throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Internal server error" });
  }

  return forWorkspace(ctx.db, {
    workspaceId: ctx.workspace.id,
    userId: ctx.session.userId,
    membershipId: ctx.workspace.membershipId,
    role: ctx.workspace.role,
  });
}
