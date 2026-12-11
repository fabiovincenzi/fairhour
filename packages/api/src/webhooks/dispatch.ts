import type { JsonObject, Webhook, WebhookDelivery } from "@fairhour/db";

/** The repository operations an event source needs to fan a webhook event out. */
export interface WebhookEventStore {
  listActiveForEvent(event: string): Promise<readonly Pick<Webhook, "id">[]>;
  enqueueDelivery(input: {
    readonly webhookId: string;
    readonly event: string;
    readonly payload: JsonObject;
  }): Promise<WebhookDelivery | null>;
}

/**
 * Queue a domain event for every active webhook subscribed to it. A paused or archived webhook
 * is skipped (the repository returns null), so it receives no event. Returns how many deliveries
 * were queued.
 */
export async function dispatchWebhookEvent({
  repository,
  event,
  payload,
}: {
  readonly repository: WebhookEventStore;
  readonly event: string;
  readonly payload: JsonObject;
}): Promise<number> {
  const webhooks = await repository.listActiveForEvent(event);
  let queued = 0;

  for (const webhook of webhooks) {
    const delivery = await repository.enqueueDelivery({
      webhookId: webhook.id,
      event,
      payload,
    });
    if (delivery !== null) queued += 1;
  }

  return queued;
}
