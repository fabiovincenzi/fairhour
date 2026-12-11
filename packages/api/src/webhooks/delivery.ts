import type { JsonObject, Webhook, WebhookDelivery, WebhookDeliveryResult } from "@fairhour/db";
import type { LookupFunction } from "node:net";
import { Agent, type Dispatcher } from "undici";
import {
  assertSafeWebhookUrl,
  type HostResolver,
  type ResolvedAddress,
  type SafeWebhookTarget,
} from "./ssrf.ts";
import {
  signWebhookPayload,
  unixTimestamp,
  WEBHOOK_DELIVERY_HEADER,
  WEBHOOK_EVENT_HEADER,
  WEBHOOK_SIGNATURE_HEADER,
  WEBHOOK_TIMESTAMP_HEADER,
} from "./signature.ts";

/** The initial attempt plus five retries. */
export const MAX_WEBHOOK_ATTEMPTS = 6;
/** First retry waits this long; every later retry doubles it. */
export const WEBHOOK_BACKOFF_BASE_MS = 30_000;
/** No retry is scheduled further away than an hour. */
export const WEBHOOK_BACKOFF_MAX_MS = 60 * 60 * 1000;
/** A delivery request is abandoned after this long. */
export const WEBHOOK_TIMEOUT_MS = 10_000;
/** The response body kept in the delivery log; never a request header or the signing secret. */
export const WEBHOOK_RESPONSE_EXCERPT_LIMIT = 1000;

export interface WebhookDeliveryTarget {
  /** The webhook id, sent as the delivery id when no delivery row id is available. */
  readonly id: string;
  readonly url: string;
  readonly secret: string;
}

export interface WebhookDeliveryAttempt {
  readonly id: string;
  readonly event: string;
  readonly payload: JsonObject;
  /** Attempts already recorded before this one; the first attempt is zero. */
  readonly attempts: number;
}

export interface DeliverWebhookOptions {
  readonly target: WebhookDeliveryTarget;
  readonly delivery: WebhookDeliveryAttempt;
  readonly now?: Date;
  readonly fetchImpl?: typeof fetch | undefined;
  readonly resolveHost?: HostResolver | undefined;
  readonly timeoutMs?: number | undefined;
  readonly maxAttempts?: number | undefined;
}

/** The outcome of one HTTP attempt, ready to be written to the delivery log. */
export interface WebhookDeliveryOutcome {
  readonly status: "succeeded" | "failed";
  readonly at: Date;
  readonly responseStatus: number | null;
  readonly responseExcerpt: string | null;
  readonly error: string | null;
  /** The next retry instant, or null when this attempt is terminal. */
  readonly nextAttemptAt: Date | null;
}

/** Exponential backoff for an attempt (1 = the first retry). */
export function backoffDelayMs(
  attempt: number,
  baseMs: number = WEBHOOK_BACKOFF_BASE_MS,
  maxMs: number = WEBHOOK_BACKOFF_MAX_MS,
): number {
  const exponent = Math.max(0, Math.trunc(attempt) - 1);
  return Math.min(baseMs * 2 ** exponent, maxMs);
}

/** HTTP statuses worth retrying: timeout, rate limiting and server failures. */
export function isRetryableWebhookStatus(status: number): boolean {
  return status === 408 || status === 425 || status === 429 || status >= 500;
}

function serializePayload(payload: JsonObject): string {
  return JSON.stringify(payload);
}

function errorMessage(error: unknown): string {
  return (error instanceof Error ? error.message : "The webhook request failed").slice(0, 1000);
}

function retryAt(
  attempt: number,
  now: Date,
  maxAttempts: number,
  retryAfterMs?: number,
): Date | null {
  if (attempt >= maxAttempts) return null;
  const delay = Math.max(backoffDelayMs(attempt), retryAfterMs ?? 0);
  return new Date(now.getTime() + Math.min(delay, WEBHOOK_BACKOFF_MAX_MS));
}

function retryAfterFromHeaders(headers: Headers, now: Date): number | undefined {
  const value = headers.get("retry-after");
  if (value === null) return undefined;
  if (/^\d+$/u.test(value.trim())) return Number(value) * 1000;
  const date = Date.parse(value);
  return Number.isNaN(date) ? undefined : Math.max(0, date - now.getTime());
}

/**
 * A DNS lookup that returns only the addresses validated by {@link assertSafeWebhookUrl}. Wiring it
 * into the undici connector pins the connection so the host name is never resolved a second time.
 */
export function pinnedLookup(addresses: readonly ResolvedAddress[]): LookupFunction {
  return (_hostname, options, callback) => {
    if (options.all) {
      callback(
        null,
        addresses.map(({ address, family }) => ({ address, family })),
      );
      return;
    }
    const first = addresses[0];
    if (first === undefined) {
      callback(new Error("The webhook host resolved to no address"), []);
      return;
    }
    callback(null, first.address, first.family);
  };
}

/** A one-shot dispatcher whose connector uses only the validated addresses. */
function createPinnedDispatcher(target: SafeWebhookTarget): Dispatcher {
  return new Agent({ connect: { lookup: pinnedLookup(target.addresses) } });
}

/** Close a dispatcher after the request is done; a failed close must not mask the outcome. */
async function closeDispatcher(dispatcher: Dispatcher): Promise<void> {
  try {
    await dispatcher.close();
  } catch {
    // Best effort: the socket is closed when the process exits even if graceful close fails.
  }
}

/**
 * Send one signed webhook request. SSRF is checked before every attempt and the connection is
 * pinned to the validated addresses, redirects are not followed, and a failed attempt gets an
 * exponential `nextAttemptAt` until the attempt budget is exhausted.
 */
export async function deliverWebhook({
  target,
  delivery,
  now = new Date(),
  fetchImpl = fetch,
  resolveHost,
  timeoutMs = WEBHOOK_TIMEOUT_MS,
  maxAttempts = MAX_WEBHOOK_ATTEMPTS,
}: DeliverWebhookOptions): Promise<WebhookDeliveryOutcome> {
  const attempt = Math.max(1, delivery.attempts + 1);

  let safeTarget: SafeWebhookTarget;
  try {
    safeTarget = await assertSafeWebhookUrl(target.url, resolveHost);
  } catch (error) {
    return {
      status: "failed",
      at: now,
      responseStatus: null,
      responseExcerpt: null,
      error: errorMessage(error),
      nextAttemptAt: retryAt(attempt, now, maxAttempts),
    };
  }

  const body = serializePayload(delivery.payload);
  const timestamp = unixTimestamp(now);
  const signature = signWebhookPayload(target.secret, timestamp, body);

  // Pin the connection to the addresses validated above so a rebinding host cannot swap a public
  // address for a private one between validation and the request being sent.
  const dispatcher = createPinnedDispatcher(safeTarget);

  let response: Response;
  try {
    // The undici dispatcher pins the connection to the validated addresses. It is a Node-only
    // `RequestInit` member, so the whole options object is asserted through `unknown` rather than
    // fighting the DOM `RequestInit` that apps/web typechecks this package with.
    const init = {
      method: "POST",
      headers: {
        "content-type": "application/json; charset=utf-8",
        "user-agent": "Fairhour-Webhooks/1.0",
        [WEBHOOK_EVENT_HEADER]: delivery.event,
        [WEBHOOK_DELIVERY_HEADER]: delivery.id,
        [WEBHOOK_TIMESTAMP_HEADER]: String(timestamp),
        [WEBHOOK_SIGNATURE_HEADER]: signature,
      },
      body,
      redirect: "manual",
      signal: AbortSignal.timeout(timeoutMs),
      dispatcher,
    } as unknown as RequestInit;
    response = await fetchImpl(safeTarget.url, init);
  } catch (error) {
    await closeDispatcher(dispatcher);
    return {
      status: "failed",
      at: now,
      responseStatus: null,
      responseExcerpt: null,
      error: errorMessage(error),
      nextAttemptAt: retryAt(attempt, now, maxAttempts),
    };
  }

  let responseText: string;
  try {
    responseText = await response.text();
  } catch {
    responseText = "";
  }
  await closeDispatcher(dispatcher);
  const responseExcerpt =
    responseText === "" ? null : responseText.slice(0, WEBHOOK_RESPONSE_EXCERPT_LIMIT);

  if (response.ok) {
    return {
      status: "succeeded",
      at: now,
      responseStatus: response.status,
      responseExcerpt,
      error: null,
      nextAttemptAt: null,
    };
  }

  const retryable = isRetryableWebhookStatus(response.status);
  return {
    status: "failed",
    at: now,
    responseStatus: response.status,
    responseExcerpt,
    error: `The webhook endpoint answered with HTTP ${response.status}`,
    nextAttemptAt: retryable
      ? retryAt(attempt, now, maxAttempts, retryAfterFromHeaders(response.headers, now))
      : null,
  };
}

/** The repository operations the delivery worker needs from `@fairhour/db`. */
export interface WebhookDeliveryStore {
  markDelivery(id: string, result: WebhookDeliveryResult): Promise<WebhookDelivery>;
  getSigningSecret(id: string): Promise<string | null>;
}

export interface ProcessWebhookDeliveryOptions {
  readonly repository: WebhookDeliveryStore;
  readonly webhook: Pick<Webhook, "id" | "url"> & { readonly active?: boolean };
  readonly delivery: Pick<WebhookDelivery, "id" | "event" | "payload" | "attempts">;
  readonly now?: Date;
  readonly fetchImpl?: typeof fetch | undefined;
  readonly resolveHost?: HostResolver | undefined;
  readonly timeoutMs?: number | undefined;
  readonly maxAttempts?: number | undefined;
}

/**
 * Claim a pending delivery, send it and write the outcome back. On a retryable failure the log row
 * goes back to `pending` with `nextAttemptAt` set, so the next worker tick picks it up with backoff.
 */
export async function processWebhookDelivery({
  repository,
  webhook,
  delivery,
  now = new Date(),
  fetchImpl,
  resolveHost,
  timeoutMs,
  maxAttempts,
}: ProcessWebhookDeliveryOptions): Promise<WebhookDelivery> {
  if (webhook.active === false) {
    return repository.markDelivery(delivery.id, {
      status: "failed",
      at: now.toISOString(),
      error: "The webhook is paused",
    });
  }

  await repository.markDelivery(delivery.id, {
    status: "delivering",
    at: now.toISOString(),
  });

  const secret = await repository.getSigningSecret(webhook.id);
  if (secret === null) {
    return repository.markDelivery(delivery.id, {
      status: "failed",
      at: now.toISOString(),
      error: "The webhook no longer exists",
    });
  }

  const outcome = await deliverWebhook({
    target: { id: webhook.id, url: webhook.url, secret },
    delivery: {
      id: delivery.id,
      event: delivery.event,
      payload: delivery.payload,
      attempts: delivery.attempts,
    },
    now,
    fetchImpl,
    resolveHost,
    timeoutMs,
    maxAttempts,
  });

  return repository.markDelivery(delivery.id, {
    status: outcome.status,
    at: outcome.at.toISOString(),
    responseStatus: outcome.responseStatus,
    responseExcerpt: outcome.responseExcerpt,
    error: outcome.error,
    nextAttemptAt: outcome.nextAttemptAt?.toISOString() ?? null,
  });
}
