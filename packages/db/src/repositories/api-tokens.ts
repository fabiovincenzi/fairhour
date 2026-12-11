import { createHash, randomBytes } from "node:crypto";
import { and, desc, eq, gt, isNull, or, sql } from "drizzle-orm";
import { z } from "zod";
import { apiTokens } from "../schema/api-tokens.ts";
import { WorkspaceRepository } from "./base.ts";
import type { Id, IsoInstant, ListOptions, Page, UserId } from "./context.ts";
import { guardQuery } from "./guard.ts";

/** The capabilities a personal access token can grant. */
export type ApiTokenScope = "read" | "write";

export const apiTokenScopeSchema = z.enum(["read", "write"]);

/** A personal access token of the signed-in user; the token itself is never stored. */
export interface ApiToken {
  readonly id: Id;
  readonly workspaceId: Id;
  readonly userId: UserId;
  readonly name: string;
  /** Non-secret display prefix, e.g. `fh_7c2a1b9d`; safe to show in lists. */
  readonly tokenPrefix: string;
  readonly scopes: readonly ApiTokenScope[];
  readonly expiresAt: IsoInstant | null;
  readonly lastUsedAt: IsoInstant | null;
  readonly revokedAt: IsoInstant | null;
  readonly createdAt: IsoInstant;
  readonly updatedAt: IsoInstant;
}

export interface ApiTokenListOptions extends ListOptions {
  /** Include revoked tokens (hidden by default). */
  readonly includeRevoked?: boolean;
}

export interface NewApiToken {
  readonly name: string;
  readonly scopes: readonly ApiTokenScope[];
  readonly expiresAt?: IsoInstant | null;
}

/** What creating a token returns: the row without its hash and the one-time plain token. */
export interface CreatedApiToken {
  readonly apiToken: ApiToken;
  readonly token: string;
}

const newApiTokenSchema = z.object({
  name: z.string().trim().min(1).max(120),
  scopes: z
    .array(apiTokenScopeSchema)
    .min(1)
    .max(2)
    .refine((scopes) => new Set(scopes).size === scopes.length, {
      message: "A token scope may only appear once",
    }),
  expiresAt: z.iso.datetime().nullable().optional(),
});

interface CreateApiTokenValues {
  readonly name: string;
  readonly scopes: readonly ApiTokenScope[];
  readonly expiresAt: Date | null;
}

const DEFAULT_PAGE_SIZE = 50;
const MAX_PAGE_SIZE = 200;
const TOKEN_PREFIX = "fh_";
const PREFIX_BYTES = 4;
const SECRET_BYTES = 32;

const cursorSchema = z.object({ createdAt: z.iso.datetime(), id: z.uuid() });

type ApiTokenRow = typeof apiTokens.$inferSelect;

/** SHA-256 hex of a full token; only this value is stored. */
export function hashApiToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

function generateToken(): { readonly token: string; readonly tokenPrefix: string } {
  const tokenPrefix = `${TOKEN_PREFIX}${randomBytes(PREFIX_BYTES).toString("hex")}`;
  const secret = randomBytes(SECRET_BYTES).toString("base64url");
  return { token: `${tokenPrefix}_${secret}`, tokenPrefix };
}

function toApiToken(row: ApiTokenRow): ApiToken {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    userId: row.userId,
    name: row.name,
    tokenPrefix: row.tokenPrefix,
    scopes: z.array(apiTokenScopeSchema).parse(row.scopes),
    expiresAt: row.expiresAt?.toISOString() ?? null,
    lastUsedAt: row.lastUsedAt?.toISOString() ?? null,
    revokedAt: row.revokedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function pageLimit(limit: number | undefined): number {
  if (limit === undefined || !Number.isFinite(limit)) return DEFAULT_PAGE_SIZE;
  return Math.min(Math.max(Math.trunc(limit), 1), MAX_PAGE_SIZE);
}

function encodeCursor(row: Pick<ApiTokenRow, "createdAt" | "id">): string {
  return Buffer.from(
    JSON.stringify({ createdAt: row.createdAt.toISOString(), id: row.id }),
    "utf8",
  ).toString("base64url");
}

function decodeCursor(cursor: string): { readonly createdAt: string; readonly id: string } {
  const parsed: unknown = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8"));
  return cursorSchema.parse(parsed);
}

function parseNewApiToken(input: NewApiToken): CreateApiTokenValues {
  const value = newApiTokenSchema.parse(input);
  return {
    name: value.name,
    scopes: (["read", "write"] as const).filter((scope) => value.scopes.includes(scope)),
    expiresAt:
      value.expiresAt === undefined || value.expiresAt === null ? null : new Date(value.expiresAt),
  };
}

/**
 * Personal access tokens of one workspace. Listing and revocation only see the signed-in user's
 * own tokens; authentication is used by the public API auth layer and accepts only a token that
 * belongs to the selected workspace, is not revoked and has not expired.
 */
export class ApiTokensRepository extends WorkspaceRepository {
  async list(options: ApiTokenListOptions = {}): Promise<Page<ApiToken>> {
    const limit = pageLimit(options.limit);
    const conditions = [
      eq(apiTokens.workspaceId, this.ctx.workspaceId),
      eq(apiTokens.userId, this.ctx.userId),
    ];

    if (options.includeRevoked !== true) conditions.push(isNull(apiTokens.revokedAt));

    if (options.cursor !== undefined) {
      const cursor = decodeCursor(options.cursor);
      conditions.push(
        sql`(${apiTokens.createdAt}, ${apiTokens.id}) < (${cursor.createdAt}::timestamptz, ${cursor.id}::uuid)`,
      );
    }

    const rows = await this.db
      .select()
      .from(apiTokens)
      .where(and(...conditions))
      .orderBy(desc(apiTokens.createdAt), desc(apiTokens.id))
      .limit(limit + 1);

    const hasMore = rows.length > limit;
    const items = hasMore ? rows.slice(0, limit) : rows;
    const last = items.at(-1);

    return {
      items: items.map((row) => toApiToken(row)),
      nextCursor: hasMore && last !== undefined ? encodeCursor(last) : null,
    };
  }

  async create(input: NewApiToken): Promise<CreatedApiToken> {
    const value = parseNewApiToken(input);
    const generated = generateToken();
    const row = await guardQuery(async () => {
      const [created] = await this.db
        .insert(apiTokens)
        .values({
          workspaceId: this.ctx.workspaceId,
          userId: this.ctx.userId,
          name: value.name,
          tokenPrefix: generated.tokenPrefix,
          tokenHash: hashApiToken(generated.token),
          scopes: [...value.scopes],
          expiresAt: value.expiresAt,
        })
        .returning();
      return created;
    });
    if (row === undefined) throw new Error("API token insert returned no row");
    return { apiToken: toApiToken(row), token: generated.token };
  }

  async revoke(id: Id, at: IsoInstant): Promise<void> {
    const row = await guardQuery(async () => {
      const [updated] = await this.db
        .update(apiTokens)
        .set({ revokedAt: new Date(at) })
        .where(and(this.tenantWhere(apiTokens, id), eq(apiTokens.userId, this.ctx.userId)))
        .returning({ id: apiTokens.id });
      return updated;
    });
    this.requireRow(row, "API token", id);
  }

  /**
   * Resolve a plain token for the public API. On success `last_used_at` is updated in the same
   * statement, so revoked and expired tokens never look used.
   */
  async authenticate(token: string, at: IsoInstant): Promise<ApiToken | null> {
    const instant = new Date(at);
    const row = await guardQuery(async () => {
      const [updated] = await this.db
        .update(apiTokens)
        .set({ lastUsedAt: instant })
        .where(
          and(
            eq(apiTokens.workspaceId, this.ctx.workspaceId),
            eq(apiTokens.tokenHash, hashApiToken(token)),
            isNull(apiTokens.revokedAt),
            or(isNull(apiTokens.expiresAt), gt(apiTokens.expiresAt, instant)),
          ),
        )
        .returning();
      return updated;
    });
    return row === undefined ? null : toApiToken(row);
  }
}
