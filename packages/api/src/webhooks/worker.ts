import type { ClaimedWebhookDelivery, WebhookDelivery, WebhookDeliveryResult } from "@fairhour/db";
import { processWebhookDelivery, type WebhookDeliveryStore } from "./delivery.ts";
import type { HostResolver } from "./ssrf.ts";

/** How many due deliveries one worker cycle claims at most. */
export const WEBHOOK_WORKER_BATCH_SIZE = 50;
/** How often the host application should call {@link runWebhookDeliveryCycle}. */
export const WEBHOOK_WORKER_INTERVAL_MS = 15_000;

/** The system-level queue operations the worker needs; `WebhookDeliveryQueue` implements them. */
export interface WebhookDeliveryWorkerStore {
  claimDue(now: Date, limit: number): Promise<readonly ClaimedWebhookDelivery[]>;
  getSigningSecret(workspaceId: string, webhookId: string): Promise<string | null>;
  markDelivery(
    workspaceId: string,
    id: string,
    result: WebhookDeliveryResult,
  ): Promise<WebhookDelivery>;
}

export interface RunWebhookDeliveryCycleOptions {
  readonly store: WebhookDeliveryWorkerStore;
  readonly now?: Date;
  readonly batchSize?: number;
  readonly fetchImpl?: typeof fetch | undefined;
  readonly resolveHost?: HostResolver | undefined;
  readonly timeoutMs?: number | undefined;
  readonly maxAttempts?: number | undefined;
  /** Called for one delivery that could not be processed, so the next cycle still runs. */
  readonly onError?: (error: unknown) => void;
}

/**
 * Claim every delivery that is due and send it, one at a time, with the same retry/backoff and
 * SSRF rules as a first attempt. Returns how many deliveries were processed. A failure of one
 * delivery does not stop the cycle.
 */
export async function runWebhookDeliveryCycle({
  store,
  now = new Date(),
  batchSize = WEBHOOK_WORKER_BATCH_SIZE,
  fetchImpl,
  resolveHost,
  timeoutMs,
  maxAttempts,
  onError,
}: RunWebhookDeliveryCycleOptions): Promise<number> {
  const claimed = await store.claimDue(now, batchSize);
  let processed = 0;

  for (const item of claimed) {
    const repository: WebhookDeliveryStore = {
      markDelivery: (id, result) => store.markDelivery(item.delivery.workspaceId, id, result),
      getSigningSecret: (id) => store.getSigningSecret(item.delivery.workspaceId, id),
    };

    try {
      await processWebhookDelivery({
        repository,
        webhook: item.webhook,
        delivery: item.delivery,
        now,
        fetchImpl,
        resolveHost,
        timeoutMs,
        maxAttempts,
      });
      processed += 1;
    } catch (error) {
      onError?.(error);
    }
  }

  return processed;
}
