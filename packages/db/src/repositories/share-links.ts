import { createHash, createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { localDateOf } from "@fairhour/core";
import { and, desc, eq, gt, isNull, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import { shareLinks } from "../schema/share-links.ts";
import { WorkspaceRepository, type Queryable } from "./base.ts";
import type { Id, IsoInstant, JsonObject, ListOptions, Page, UserId } from "./context.ts";
import { guardQuery } from "./guard.ts";
import { reportGroupBySchema } from "./reports.ts";

/** The kinds of read-only content a share link can expose. New kinds are forward migrations. */
export const shareLinkKindSchema = z.enum(["report"]);

export type ShareLinkKind = z.infer<typeof shareLinkKindSchema>;

/** Filters stored with a report share link and replayed on the public read-only view. */
export const reportShareParamsSchema = z
  .object({
    from: z.iso.date(),
    to: z.iso.date(),
    timeZone: z.string().min(1).max(64),
    groupBy: reportGroupBySchema,
    clientId: z.uuid().optional(),
    projectId: z.uuid().optional(),
    taskId: z.uuid().optional(),
    tagIds: z.array(z.uuid()).max(200).optional(),
    userId: z.string().min(1).optional(),
    billable: z.boolean().optional(),
  })
  .strict()
  .superRefine((value, ctx) => {
    if (value.from > value.to) {
      ctx.addIssue({ code: "custom", path: ["from"], message: "from must not be after to" });
    }
  })
  .refine(
    (value) => {
      try {
        localDateOf("1970-01-01T00:00:00Z", value.timeZone);
        return true;
      } catch {
        return false;
      }
    },
    { path: ["timeZone"], message: "Expected an IANA time zone" },
  );

export type ReportShareParams = z.infer<typeof reportShareParamsSchema>;

/** A share link of one workspace. The signed token and its hash are never part of this object. */
export interface ShareLink {
  readonly id: Id;
  readonly workspaceId: Id;
  readonly createdBy: UserId;
  readonly kind: ShareLinkKind;
  readonly params: JsonObject;
  readonly expiresAt: IsoInstant;
  readonly revokedAt: IsoInstant | null;
  readonly lastAccessedAt: IsoInstant | null;
  readonly createdAt: IsoInstant;
  readonly updatedAt: IsoInstant;
}

export interface NewShareLink {
  readonly kind: ShareLinkKind;
  readonly params: JsonObject;
  readonly expiresAt: IsoInstant;
}

export interface ShareLinkListOptions extends ListOptions {
  /** Include revoked links (hidden by default). */
  readonly includeRevoked?: boolean;
}

/** A newly created link and its plain token; the token is shown only once. */
export interface CreatedShareLink {
  readonly shareLink: ShareLink;
  /** URL-safe signed token in the form `id.payload.HMAC`. */
  readonly token: string;
}

export interface VerifiedShareLinkToken {
  readonly id: Id;
  readonly expiresAt: IsoInstant;
}

const newShareLinkSchema = z
  .object({
    kind: shareLinkKindSchema,
    params: z.custom<JsonObject>(
      (value) => typeof value === "object" && value !== null && !Array.isArray(value),
      { error: "Expected a JSON object" },
    ),
    expiresAt: z.iso.datetime({ offset: true }),
  })
  .strict();

const tokenPayloadSchema = z.object({ exp: z.number().int().nonnegative() }).strict();

const cursorSchema = z.object({ createdAt: z.iso.datetime(), id: z.uuid() });

const DEFAULT_PAGE_SIZE = 50;
const MAX_PAGE_SIZE = 200;

type ShareLinkRow = typeof shareLinks.$inferSelect;

/** SHA-256 hex of the full signed token; only this value is stored. */
export function hashShareLinkToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

function signTokenPayload(id: Id, payload: string, secret: string): string {
  return createHmac("sha256", secret).update(`${id}.${payload}`, "utf8").digest("base64url");
}

function safeEqualBase64Url(left: string, right: string): boolean {
  const pattern = /^[A-Za-z0-9_-]+$/;
  if (!pattern.test(left) || !pattern.test(right)) return false;
  const leftBytes = Buffer.from(left, "base64url");
  const rightBytes = Buffer.from(right, "base64url");
  return leftBytes.length === rightBytes.length && timingSafeEqual(leftBytes, rightBytes);
}

/**
 * Create the signed token of a share link: `id.payload.HMAC`, with the payload carrying the expiry
 * in Unix milliseconds. Only the SHA-256 hash of the complete token is stored in the database.
 */
export function createShareLinkToken(input: {
  readonly id: Id;
  readonly expiresAt: IsoInstant;
  readonly secret: string;
}): string {
  const id = z.uuid().parse(input.id);
  const expiresAt = z.iso.datetime().parse(input.expiresAt);
  const secret = z.string().min(1).parse(input.secret);
  const expiresAtMs = Date.parse(expiresAt);
  const payload = Buffer.from(JSON.stringify({ exp: expiresAtMs }), "utf8").toString("base64url");
  return `${id}.${payload}.${signTokenPayload(id, payload, secret)}`;
}

/**
 * Verify a share link token's signature, shape and expiry. Returns null for a tampered, malformed
 * or expired token; revocation is checked against the database row separately.
 */
export function verifyShareLinkToken(
  token: string,
  secret: string,
  at: IsoInstant,
): VerifiedShareLinkToken | null {
  const atMs = Date.parse(at);
  if (!Number.isFinite(atMs) || secret.length === 0) return null;

  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [idPart, payloadPart, signaturePart] = parts;
  if (idPart === undefined || payloadPart === undefined || signaturePart === undefined) return null;

  const idResult = z.uuid().safeParse(idPart);
  if (!idResult.success) return null;

  const expected = signTokenPayload(idResult.data, payloadPart, secret);
  if (!safeEqualBase64Url(expected, signaturePart)) return null;

  let decoded: unknown;
  try {
    decoded = JSON.parse(Buffer.from(payloadPart, "base64url").toString("utf8"));
  } catch {
    return null;
  }
  const payload = tokenPayloadSchema.safeParse(decoded);
  if (!payload.success || payload.data.exp <= atMs) return null;

  return { id: idResult.data, expiresAt: new Date(payload.data.exp).toISOString() };
}

function toShareLink(row: ShareLinkRow): ShareLink {
  const kind = shareLinkKindSchema.parse(row.kind);
  const params = z
    .custom<JsonObject>(
      (value) => typeof value === "object" && value !== null && !Array.isArray(value),
      { error: "Expected a JSON object" },
    )
    .parse(row.params);
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    createdBy: row.createdBy,
    kind,
    params,
    expiresAt: row.expiresAt.toISOString(),
    revokedAt: row.revokedAt?.toISOString() ?? null,
    lastAccessedAt: row.lastAccessedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function pageLimit(limit: number | undefined): number {
  if (limit === undefined || !Number.isFinite(limit)) return DEFAULT_PAGE_SIZE;
  return Math.min(Math.max(Math.trunc(limit), 1), MAX_PAGE_SIZE);
}

function encodeCursor(row: Pick<ShareLinkRow, "createdAt" | "id">): string {
  return Buffer.from(
    JSON.stringify({ createdAt: row.createdAt.toISOString(), id: row.id }),
    "utf8",
  ).toString("base64url");
}

function decodeCursor(cursor: string): { readonly createdAt: string; readonly id: string } {
  const parsed: unknown = JSON.parse(Buffer.from(cursor, "base64url").toString("utf8"));
  return cursorSchema.parse(parsed);
}

/**
 * Share links of one workspace. Creating a link signs its token with the server secret and stores
 * only the SHA-256 hash; listing and revocation are tenant-scoped.
 */
export class ShareLinksRepository extends WorkspaceRepository {
  async list(options: ShareLinkListOptions = {}): Promise<Page<ShareLink>> {
    const limit = pageLimit(options.limit);
    const conditions: SQL[] = [eq(shareLinks.workspaceId, this.ctx.workspaceId)];

    if (options.includeRevoked !== true) conditions.push(isNull(shareLinks.revokedAt));

    if (options.cursor !== undefined) {
      const cursor = decodeCursor(options.cursor);
      conditions.push(
        sql`(${shareLinks.createdAt}, ${shareLinks.id}) < (${cursor.createdAt}::timestamptz, ${cursor.id}::uuid)`,
      );
    }

    const rows = await this.db
      .select()
      .from(shareLinks)
      .where(and(...conditions))
      .orderBy(desc(shareLinks.createdAt), desc(shareLinks.id))
      .limit(limit + 1);

    const hasMore = rows.length > limit;
    const items = hasMore ? rows.slice(0, limit) : rows;
    const last = items.at(-1);

    return {
      items: items.map((row) => toShareLink(row)),
      nextCursor: hasMore && last !== undefined ? encodeCursor(last) : null,
    };
  }

  async get(id: Id): Promise<ShareLink | null> {
    const [row] = await this.db
      .select()
      .from(shareLinks)
      .where(this.tenantWhere(shareLinks, id))
      .limit(1);
    return row === undefined ? null : toShareLink(row);
  }

  async create(input: NewShareLink, secret: string): Promise<CreatedShareLink> {
    const value = newShareLinkSchema.parse(input);
    const params = reportShareParamsSchema.parse(value.params);

    const id = randomUUID();
    const expiresAt = new Date(value.expiresAt).toISOString();
    const token = createShareLinkToken({ id, expiresAt, secret });
    const row = await guardQuery(async () => {
      const [created] = await this.db
        .insert(shareLinks)
        .values({
          id,
          workspaceId: this.ctx.workspaceId,
          createdBy: this.ctx.userId,
          kind: value.kind,
          params: { ...params },
          tokenHash: hashShareLinkToken(token),
          expiresAt: new Date(expiresAt),
        })
        .returning();
      return created;
    });
    if (row === undefined) throw new Error("Share link insert returned no row");
    return { shareLink: toShareLink(row), token };
  }

  async revoke(id: Id, at: IsoInstant): Promise<void> {
    const row = await guardQuery(async () => {
      const [updated] = await this.db
        .update(shareLinks)
        .set({ revokedAt: new Date(at) })
        .where(this.tenantWhere(shareLinks, id))
        .returning({ id: shareLinks.id });
      return updated;
    });
    this.requireRow(row, "share link", id);
  }
}

export interface ResolveShareLinkInput {
  readonly token: string;
  readonly secret: string;
  readonly at: IsoInstant;
}

/**
 * Public path: verify the HMAC and expiry of a share token, then atomically check that its row is
 * not revoked and not expired and record the access. The lookup by unique token hash is deliberate:
 * a public request carries no workspace, and the signed token is the capability that names it.
 * Returns null for any tampered, expired, revoked or unknown token and never updates such a row.
 */
export async function resolveShareLinkToken(
  db: Queryable,
  input: ResolveShareLinkInput,
): Promise<ShareLink | null> {
  const verified = verifyShareLinkToken(input.token, input.secret, input.at);
  if (verified === null) return null;

  const instant = new Date(input.at);
  const row = await guardQuery(async () => {
    const [updated] = await db
      .update(shareLinks)
      .set({ lastAccessedAt: instant })
      .where(
        and(
          eq(shareLinks.id, verified.id),
          eq(shareLinks.tokenHash, hashShareLinkToken(input.token)),
          isNull(shareLinks.revokedAt),
          gt(shareLinks.expiresAt, instant),
        ),
      )
      .returning();
    return updated;
  });
  return row === undefined ? null : toShareLink(row);
}
