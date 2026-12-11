import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { and, asc, desc, eq, inArray, isNull, lte, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import { webhookDeliveries, webhooks } from "../schema/webhooks.ts";
import { WorkspaceRepository, type Queryable } from "./base.ts";
import type {
  ArchiveFields,
  AuditFields,
  Id,
  IsoInstant,
  JsonObject,
  ListOptions,
  Page,
} from "./context.ts";
import { NotFoundError } from "./errors.ts";
import { guardQuery } from "./guard.ts";

/** The event names a webhook can subscribe to. Unknown future events stay valid strings. */
export const webhookEventNameSchema = z
  .string()
  .min(3)
  .max(120)
  .regex(
    /^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/,
    "Expected a dotted lower-case event name, for example time_entry.created",
  );

/** A public HTTPS endpoint. The API additionally resolves the host and rejects private addresses. */
export const webhookUrlSchema = z
  .string()
  .max(2048)
  .refine(
    (value) => {
      let url: URL;
      try {
        url = new URL(value);
      } catch {
        return false;
      }
      return (
        url.protocol === "https:" &&
        url.hostname !== "" &&
        url.username === "" &&
        url.password === "" &&
        url.hash === ""
      );
    },
    { error: "Expected a public HTTPS URL without credentials or a fragment" },
  );

/** One or more unique events are required; the database enforces the same invariant. */
export const webhookEventsSchema = z
  .array(webhookEventNameSchema)
  .min(1)
  .max(100)
  .refine((events) => new Set(events).size === events.length, {
    message: "An event may only appear once",
  });

export const webhookDeliveryStatusSchema = z.enum(["pending", "delivering", "succeeded", "failed"]);

export type WebhookDeliveryStatus = z.infer<typeof webhookDeliveryStatusSchema>;

/** A webhook of one workspace. The signing secret is never part of the domain object. */
export interface Webhook extends AuditFields, ArchiveFields {
  readonly id: Id;
  readonly workspaceId: Id;
  readonly name: string | null;
  readonly url: string;
  readonly events: readonly string[];
  readonly active: boolean;
}

/** The fields a webhook can be created with; the repository generates the signing secret. */
export interface NewWebhook {
  readonly name?: string | null;
  readonly url: string;
  readonly events: readonly string[];
  readonly active?: boolean;
}

/** The fields a webhook can be updated with; changing the secret has its own method. */
export type WebhookPatch = Partial<NewWebhook>;

/** One attempt log entry of a webhook delivery. */
export interface WebhookDelivery {
  readonly id: Id;
  readonly workspaceId: Id;
  readonly webhookId: Id;
  readonly event: string;
  readonly payload: JsonObject;
  readonly status: WebhookDeliveryStatus;
  readonly attempts: number;
  readonly nextAttemptAt: IsoInstant | null;
  readonly lastAttemptAt: IsoInstant | null;
  readonly responseStatus: number | null;
  readonly responseExcerpt: string | null;
  readonly lastError: string | null;
  readonly createdAt: IsoInstant;
  readonly deliveredAt: IsoInstant | null;
}

/** What an attempt or a state transition reports back to the repository. */
export interface WebhookDeliveryResult {
  readonly status: "delivering" | "succeeded" | "failed";
  readonly at: IsoInstant;
  readonly responseStatus?: number | null;
  readonly responseExcerpt?: string | null;
  readonly error?: string | null;
  readonly nextAttemptAt?: IsoInstant | null;
}

/** A created webhook and its one-time plain signing secret. */
export interface CreatedWebhook {
  readonly webhook: Webhook;
  readonly secret: string;
}

/** One due delivery claimed by the worker, with the active webhook it targets. */
export interface ClaimedWebhookDelivery {
  readonly delivery: WebhookDelivery;
  readonly webhook: Pick<Webhook, "id" | "workspaceId" | "url" | "active" | "archivedAt">;
}

const webhookNameSchema = z.string().trim().min(1).max(120);

const newWebhookSchema = z.object({
  name: webhookNameSchema.nullable().optional(),
  url: webhookUrlSchema,
  events: webhookEventsSchema,
  active: z.boolean().optional(),
});

const webhookPatchSchema = z.object({
  name: webhookNameSchema.nullable().optional(),
  url: webhookUrlSchema.optional(),
  events: webhookEventsSchema.optional(),
  active: z.boolean().optional(),
});

const deliveryPayloadSchema = z
  .record(z.string(), z.unknown())
  .refine((value) => !Array.isArray(value), { message: "Expected a JSON object" });

const enqueueDeliverySchema = z.object({
  webhookId: z.uuid(),
  event: webhookEventNameSchema,
  payload: deliveryPayloadSchema,
});

const markDeliverySchema = z.object({
  status: z.enum(["delivering", "succeeded", "failed"]),
  at: z.iso.datetime(),
  responseStatus: z.number().int().min(100).max(599).nullable().optional(),
  responseExcerpt: z.string().max(10_000).nullable().optional(),
  error: z.string().max(10_000).nullable().optional(),
  nextAttemptAt: z.iso.datetime().nullable().optional(),
});

const cursorSchema = z.object({ createdAt: z.iso.datetime(), id: z.uuid() });

const DEFAULT_PAGE_SIZE = 50;
const MAX_PAGE_SIZE = 200;
/**
 * A delivery claimed by the worker must be written back within this window. Rows left in
 * `delivering` for longer are stranded (for example a crashed worker) and are reclaimed as pending
 * by the next {@link WebhookDeliveryQueue.claimDue}.
 */
export const WEBHOOK_DELIVERY_LEASE_MS = 60_000;
const SECRET_PREFIX = "whsec_";
const SECRET_BYTES = 32;
const CIPHER_VERSION = "v1";
const CIPHER_ALGORITHM = "aes-256-gcm";
const CIPHER_AAD = Buffer.from("fairhour-webhook-secret-v1", "utf8");
const DEVELOPMENT_KEY = "fairhour-development-webhook-secret";

type WebhookRow = typeof webhooks.$inferSelect;
type WebhookDeliveryRow = typeof webhookDeliveries.$inferSelect;
type WebhookInput = z.infer<typeof newWebhookSchema>;

function pageLimit(limit: number | undefined): number {
  if (limit === undefined || !Number.isFinite(limit)) return DEFAULT_PAGE_SIZE;
  return Math.min(Math.max(Math.trunc(limit), 1), MAX_PAGE_SIZE);
}

function encodeCursor(row: { readonly createdAt: Date; readonly id: string }): string {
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
 * The key of the webhook-secret envelope. The app key is `BETTER_AUTH_SECRET`; a missing key is
 * tolerated only outside production so the database tests can run without the auth environment.
 */
function encryptionKey(source: Record<string, string | undefined> = process.env): Buffer {
  const raw = source.BETTER_AUTH_SECRET;
  if (raw === undefined || raw === "") {
    if (source.NODE_ENV === "production") {
      throw new Error("BETTER_AUTH_SECRET is required to encrypt webhook secrets");
    }
    return createHash("sha256").update(DEVELOPMENT_KEY, "utf8").digest();
  }
  return createHash("sha256").update(`webhook-secret:${raw}`, "utf8").digest();
}

/** Encrypt a webhook signing secret for storage; AES-256-GCM authenticates the ciphertext. */
export function encryptWebhookSecret(
  secret: string,
  source: Record<string, string | undefined> = process.env,
): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv(CIPHER_ALGORITHM, encryptionKey(source), iv);
  cipher.setAAD(CIPHER_AAD);
  const ciphertext = Buffer.concat([cipher.update(secret, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [
    CIPHER_VERSION,
    iv.toString("base64url"),
    tag.toString("base64url"),
    ciphertext.toString("base64url"),
  ].join(".");
}

/** Decrypt a stored webhook secret. A wrong key or a tampered value fails authentication. */
export function decryptWebhookSecret(
  ciphertext: string,
  source: Record<string, string | undefined> = process.env,
): string {
  const [version, ivPart, tagPart, dataPart, ...extra] = ciphertext.split(".");
  if (
    version !== CIPHER_VERSION ||
    ivPart === undefined ||
    tagPart === undefined ||
    dataPart === undefined ||
    extra.length > 0
  ) {
    throw new Error("The webhook secret is not in a supported encrypted format");
  }
  const decipher = createDecipheriv(
    CIPHER_ALGORITHM,
    encryptionKey(source),
    Buffer.from(ivPart, "base64url"),
  );
  decipher.setAAD(CIPHER_AAD);
  decipher.setAuthTag(Buffer.from(tagPart, "base64url"));
  return Buffer.concat([
    decipher.update(Buffer.from(dataPart, "base64url")),
    decipher.final(),
  ]).toString("utf8");
}

/** Generate a new one-time signing secret; only its ciphertext is stored. */
export function generateWebhookSecret(): string {
  return `${SECRET_PREFIX}${randomBytes(SECRET_BYTES).toString("base64url")}`;
}

function toWebhook(row: WebhookRow): Webhook {
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    name: row.name,
    url: row.url,
    events: [...row.events],
    active: row.active,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    createdBy: row.createdBy,
    updatedBy: row.updatedBy,
    archivedAt: row.archivedAt?.toISOString() ?? null,
    archivedBy: row.archivedBy,
  };
}

function toDelivery(row: WebhookDeliveryRow): WebhookDelivery {
  const payload = deliveryPayloadSchema.parse(row.payload);
  return {
    id: row.id,
    workspaceId: row.workspaceId,
    webhookId: row.webhookId,
    event: row.event,
    payload,
    status: webhookDeliveryStatusSchema.parse(row.status),
    attempts: row.attempts,
    nextAttemptAt: row.nextAttemptAt?.toISOString() ?? null,
    lastAttemptAt: row.lastAttemptAt?.toISOString() ?? null,
    responseStatus: row.responseStatus,
    responseExcerpt: row.responseExcerpt,
    lastError: row.lastError,
    createdAt: row.createdAt.toISOString(),
    deliveredAt: row.deliveredAt?.toISOString() ?? null,
  };
}

async function readSigningSecret(
  db: Queryable,
  workspaceId: Id,
  webhookId: Id,
): Promise<string | null> {
  const [row] = await db
    .select({ secretCiphertext: webhooks.secretCiphertext })
    .from(webhooks)
    .where(and(eq(webhooks.workspaceId, workspaceId), eq(webhooks.id, webhookId)))
    .limit(1);
  return row === undefined ? null : decryptWebhookSecret(row.secretCiphertext);
}

async function updateDelivery(
  db: Queryable,
  workspaceId: Id,
  id: Id,
  result: WebhookDeliveryResult,
): Promise<WebhookDelivery> {
  const value = markDeliverySchema.parse(result);
  const nextAttemptAt =
    value.nextAttemptAt === undefined || value.nextAttemptAt === null
      ? null
      : new Date(value.nextAttemptAt);
  const status = value.status === "failed" && nextAttemptAt !== null ? "pending" : value.status;
  const excerpt =
    value.responseExcerpt === undefined || value.responseExcerpt === null
      ? null
      : value.responseExcerpt.slice(0, 1000);
  const error =
    value.error === undefined || value.error === null ? null : value.error.slice(0, 1000);

  const row = await guardQuery(async () => {
    const [updated] = await db
      .update(webhookDeliveries)
      .set({
        status,
        attempts: sql`${webhookDeliveries.attempts} + CASE
          WHEN ${value.status} = 'delivering' THEN 1
          WHEN ${webhookDeliveries.status} = 'delivering' THEN 0
          ELSE 1
        END`,
        lastAttemptAt: new Date(value.at),
        nextAttemptAt,
        responseStatus: value.responseStatus ?? null,
        responseExcerpt: excerpt,
        lastError: error,
        deliveredAt: value.status === "succeeded" ? new Date(value.at) : null,
      })
      .where(and(eq(webhookDeliveries.workspaceId, workspaceId), eq(webhookDeliveries.id, id)))
      .returning();
    return updated;
  });
  if (row === undefined) throw new NotFoundError("webhook delivery", id);
  return toDelivery(row);
}

function insertValues(
  value: WebhookInput,
  secret: string,
  ctx: { userId: string; workspaceId: string },
) {
  return {
    workspaceId: ctx.workspaceId,
    name: value.name ?? null,
    url: value.url,
    secretCiphertext: encryptWebhookSecret(secret),
    events: [...value.events],
    active: value.active ?? true,
    createdBy: ctx.userId,
    updatedBy: ctx.userId,
  };
}

function patchValues(
  patch: z.infer<typeof webhookPatchSchema>,
): Partial<typeof webhooks.$inferInsert> {
  const values: Partial<typeof webhooks.$inferInsert> = {};
  if (patch.name !== undefined) values.name = patch.name;
  if (patch.url !== undefined) values.url = patch.url;
  if (patch.events !== undefined) values.events = [...patch.events];
  if (patch.active !== undefined) values.active = patch.active;
  return values;
}

/** CRUD, secret rotation, delivery enqueueing and the delivery log of one workspace. */
export class WebhooksRepository extends WorkspaceRepository {
  async list(options: ListOptions = {}): Promise<Page<Webhook>> {
    const limit = pageLimit(options.limit);
    const conditions: SQL[] = [eq(webhooks.workspaceId, this.ctx.workspaceId)];

    if (options.includeArchived !== true) conditions.push(isNull(webhooks.archivedAt));

    if (options.cursor !== undefined) {
      const cursor = decodeCursor(options.cursor);
      conditions.push(
        sql`(${webhooks.createdAt}, ${webhooks.id}) < (${cursor.createdAt}::timestamptz, ${cursor.id}::uuid)`,
      );
    }

    const rows = await this.db
      .select()
      .from(webhooks)
      .where(and(...conditions))
      .orderBy(desc(webhooks.createdAt), desc(webhooks.id))
      .limit(limit + 1);

    const hasMore = rows.length > limit;
    const items = hasMore ? rows.slice(0, limit) : rows;
    const last = items.at(-1);

    return {
      items: items.map((row) => toWebhook(row)),
      nextCursor: hasMore && last !== undefined ? encodeCursor(last) : null,
    };
  }

  async get(id: Id): Promise<Webhook | null> {
    const [row] = await this.db
      .select()
      .from(webhooks)
      .where(this.tenantWhere(webhooks, id))
      .limit(1);
    return row === undefined ? null : toWebhook(row);
  }

  async create(input: NewWebhook): Promise<CreatedWebhook> {
    const value = newWebhookSchema.parse(input);
    const secret = generateWebhookSecret();
    const row = await guardQuery(async () => {
      const [created] = await this.db
        .insert(webhooks)
        .values(insertValues(value, secret, this.ctx))
        .returning();
      return created;
    });
    if (row === undefined) throw new Error("webhooks insert returned no row");
    return { webhook: toWebhook(row), secret };
  }

  async update(id: Id, patch: WebhookPatch): Promise<Webhook> {
    const value = webhookPatchSchema.parse(patch);
    const row = await guardQuery(async () => {
      const [updated] = await this.db
        .update(webhooks)
        .set({ ...patchValues(value), updatedBy: this.ctx.userId })
        .where(this.tenantWhere(webhooks, id))
        .returning();
      return updated;
    });
    return toWebhook(this.requireRow(row, "webhook", id));
  }

  async archive(id: Id): Promise<Webhook> {
    const row = await guardQuery(async () => {
      const [updated] = await this.db
        .update(webhooks)
        .set({
          archivedAt: new Date(),
          archivedBy: this.ctx.userId,
          updatedBy: this.ctx.userId,
        })
        .where(this.tenantWhere(webhooks, id))
        .returning();
      return updated;
    });
    return toWebhook(this.requireRow(row, "webhook", id));
  }

  async rotateSecret(id: Id): Promise<CreatedWebhook> {
    const secret = generateWebhookSecret();
    const row = await guardQuery(async () => {
      const [updated] = await this.db
        .update(webhooks)
        .set({
          secretCiphertext: encryptWebhookSecret(secret),
          updatedBy: this.ctx.userId,
        })
        .where(this.tenantWhere(webhooks, id))
        .returning();
      return updated;
    });
    return { webhook: toWebhook(this.requireRow(row, "webhook", id)), secret };
  }

  /** The decrypted signing secret for the delivery worker; never part of a serialized webhook. */
  async getSigningSecret(id: Id): Promise<string | null> {
    return readSigningSecret(this.db, this.ctx.workspaceId, id);
  }

  /** The active, non-archived webhooks subscribed to `event`, oldest first. */
  async listActiveForEvent(event: string): Promise<readonly Webhook[]> {
    const value = webhookEventNameSchema.parse(event);
    const rows = await this.db
      .select()
      .from(webhooks)
      .where(
        and(
          eq(webhooks.workspaceId, this.ctx.workspaceId),
          eq(webhooks.active, true),
          isNull(webhooks.archivedAt),
          sql`${value} = any(${webhooks.events})`,
        ),
      )
      .orderBy(asc(webhooks.createdAt), asc(webhooks.id));
    return rows.map((row) => toWebhook(row));
  }

  /**
   * The pending deliveries due at `now` for this workspace's active webhooks, oldest first. Used
   * by the retry worker together with {@link markDelivery}.
   */
  async listPendingDeliveries(
    now: Date = new Date(),
    limit: number = DEFAULT_PAGE_SIZE,
  ): Promise<readonly ClaimedWebhookDelivery[]> {
    const rows = await this.db
      .select({ delivery: webhookDeliveries, webhook: webhooks })
      .from(webhookDeliveries)
      .innerJoin(
        webhooks,
        and(
          eq(webhooks.workspaceId, webhookDeliveries.workspaceId),
          eq(webhooks.id, webhookDeliveries.webhookId),
        ),
      )
      .where(
        and(
          eq(webhookDeliveries.workspaceId, this.ctx.workspaceId),
          eq(webhookDeliveries.status, "pending"),
          lte(webhookDeliveries.nextAttemptAt, now),
          eq(webhooks.active, true),
          isNull(webhooks.archivedAt),
        ),
      )
      .orderBy(asc(webhookDeliveries.nextAttemptAt), asc(webhookDeliveries.id))
      .limit(pageLimit(limit));

    return rows.map((row) => ({
      delivery: toDelivery(row.delivery),
      webhook: {
        id: row.webhook.id,
        workspaceId: row.webhook.workspaceId,
        url: row.webhook.url,
        active: row.webhook.active,
        archivedAt: row.webhook.archivedAt?.toISOString() ?? null,
      },
    }));
  }

  async listDeliveries(webhookId: Id, options: ListOptions = {}): Promise<Page<WebhookDelivery>> {
    const limit = pageLimit(options.limit);
    const conditions: SQL[] = [
      eq(webhookDeliveries.workspaceId, this.ctx.workspaceId),
      eq(webhookDeliveries.webhookId, webhookId),
    ];

    if (options.cursor !== undefined) {
      const cursor = decodeCursor(options.cursor);
      conditions.push(
        sql`(${webhookDeliveries.createdAt}, ${webhookDeliveries.id}) < (${cursor.createdAt}::timestamptz, ${cursor.id}::uuid)`,
      );
    }

    const rows = await this.db
      .select()
      .from(webhookDeliveries)
      .where(and(...conditions))
      .orderBy(desc(webhookDeliveries.createdAt), desc(webhookDeliveries.id))
      .limit(limit + 1);

    const hasMore = rows.length > limit;
    const items = hasMore ? rows.slice(0, limit) : rows;
    const last = items.at(-1);

    return {
      items: items.map((row) => toDelivery(row)),
      nextCursor: hasMore && last !== undefined ? encodeCursor(last) : null,
    };
  }

  /**
   * Queue one delivery. A paused or archived webhook receives no events, so nothing is inserted
   * and the method returns null. A webhook of another workspace is left to the composite foreign
   * key, which reports it as `ReferencedRowError`.
   */
  async enqueueDelivery(input: {
    readonly webhookId: Id;
    readonly event: string;
    readonly payload: JsonObject;
  }): Promise<WebhookDelivery | null> {
    const value = enqueueDeliverySchema.parse(input);
    const [webhook] = await this.db
      .select({ active: webhooks.active, archivedAt: webhooks.archivedAt })
      .from(webhooks)
      .where(this.tenantWhere(webhooks, value.webhookId))
      .limit(1);
    if (webhook !== undefined && (!webhook.active || webhook.archivedAt !== null)) return null;

    const row = await guardQuery(async () => {
      const [created] = await this.db
        .insert(webhookDeliveries)
        .values({
          workspaceId: this.ctx.workspaceId,
          webhookId: value.webhookId,
          event: value.event,
          payload: value.payload,
          status: "pending",
          attempts: 0,
          nextAttemptAt: new Date(),
        })
        .returning();
      return created;
    });
    if (row === undefined) throw new Error("webhook_deliveries insert returned no row");
    return toDelivery(row);
  }

  /**
   * Record a delivery state. Entering `delivering` counts the attempt. A failed attempt with a
   * `nextAttemptAt` goes back to `pending` so the retry worker can pick it up with backoff; without
   * one it becomes the terminal `failed` state.
   */
  async markDelivery(id: Id, result: WebhookDeliveryResult): Promise<WebhookDelivery> {
    return updateDelivery(this.db, this.ctx.workspaceId, id, result);
  }
}

/**
 * The system-level delivery queue used by the background worker. It is the only webhook data
 * access that is not bound to a user or workspace: it claims due rows across every workspace and
 * writes the outcome back with the row's own workspace key. Tenant-facing reads stay in
 * {@link WebhooksRepository}.
 */
export class WebhookDeliveryQueue {
  readonly #db: Queryable;

  constructor(db: Queryable) {
    this.#db = db;
  }

  /**
   * Claim up to `limit` due pending deliveries of active, non-archived webhooks, atomically.
   * `SKIP LOCKED` lets several workers poll the same queue without delivering a row twice. Rows
   * stranded in `delivering` for longer than {@link WEBHOOK_DELIVERY_LEASE_MS} (a worker that
   * crashed after the claim) are first reset to `pending` so they are delivered again.
   */
  async claimDue(
    now: Date = new Date(),
    limit: number = DEFAULT_PAGE_SIZE,
    leaseTimeoutMs: number = WEBHOOK_DELIVERY_LEASE_MS,
  ): Promise<readonly ClaimedWebhookDelivery[]> {
    const batch = pageLimit(limit);
    const staleBefore = new Date(now.getTime() - leaseTimeoutMs);
    return guardQuery(() =>
      this.#db.transaction(async (tx) => {
        // Reclaim deliveries stranded in `delivering` by a crashed worker.
        await tx
          .update(webhookDeliveries)
          .set({ status: "pending", nextAttemptAt: now })
          .where(
            and(
              eq(webhookDeliveries.status, "delivering"),
              lte(webhookDeliveries.lastAttemptAt, staleBefore),
            ),
          );

        const due = await tx
          .select({ id: webhookDeliveries.id })
          .from(webhookDeliveries)
          .innerJoin(
            webhooks,
            and(
              eq(webhooks.workspaceId, webhookDeliveries.workspaceId),
              eq(webhooks.id, webhookDeliveries.webhookId),
            ),
          )
          .where(
            and(
              eq(webhookDeliveries.status, "pending"),
              lte(webhookDeliveries.nextAttemptAt, now),
              eq(webhooks.active, true),
              isNull(webhooks.archivedAt),
            ),
          )
          .orderBy(asc(webhookDeliveries.nextAttemptAt), asc(webhookDeliveries.id))
          .limit(batch)
          .for("update", { of: webhookDeliveries, skipLocked: true });

        const ids = due.map((row) => row.id);
        if (ids.length === 0) return [];

        const claimed = await tx
          .update(webhookDeliveries)
          .set({ status: "delivering", lastAttemptAt: now })
          .where(inArray(webhookDeliveries.id, ids))
          .returning();
        const webhookRows = await tx
          .select()
          .from(webhooks)
          .where(
            inArray(
              webhooks.id,
              claimed.map((row) => row.webhookId),
            ),
          );
        const webhooksById = new Map(webhookRows.map((row) => [row.id, row]));

        return claimed.flatMap((row) => {
          const webhook = webhooksById.get(row.webhookId);
          if (webhook === undefined || !webhook.active || webhook.archivedAt !== null) return [];
          return [
            {
              delivery: toDelivery(row),
              webhook: {
                id: webhook.id,
                workspaceId: webhook.workspaceId,
                url: webhook.url,
                active: webhook.active,
                archivedAt: null,
              },
            },
          ];
        });
      }),
    );
  }

  /** The decrypted signing secret of a claimed delivery's webhook. */
  async getSigningSecret(workspaceId: Id, webhookId: Id): Promise<string | null> {
    return readSigningSecret(this.#db, workspaceId, webhookId);
  }

  /** Write a delivery attempt outcome back to the row of the given workspace. */
  async markDelivery(
    workspaceId: Id,
    id: Id,
    result: WebhookDeliveryResult,
  ): Promise<WebhookDelivery> {
    return updateDelivery(this.#db, workspaceId, id, result);
  }
}
