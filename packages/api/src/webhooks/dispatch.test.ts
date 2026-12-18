import type { JsonObject, WebhookDelivery } from "@fairhour/db";
import { describe, expect, it } from "vitest";
import { dispatchWebhookEvent, type WebhookEventStore } from "./dispatch.ts";

const delivery: WebhookDelivery = {
  id: "delivery-1",
  workspaceId: "workspace-1",
  webhookId: "webhook-1",
  event: "time_entry.created",
  payload: { id: "entry-1" },
  status: "pending",
  attempts: 0,
  nextAttemptAt: new Date("2026-01-01T00:00:00.000Z").toISOString(),
  lastAttemptAt: null,
  responseStatus: null,
  responseExcerpt: null,
  lastError: null,
  createdAt: new Date("2026-01-01T00:00:00.000Z").toISOString(),
  deliveredAt: null,
};

function store(
  webhooks: readonly { readonly id: string }[],
  enqueue: (webhookId: string) => WebhookDelivery | null,
): WebhookEventStore & {
  readonly calls: string[];
} {
  const calls: string[] = [];
  return {
    calls,
    listActiveForEvent: () => Promise.resolve(webhooks),
    enqueueDelivery: (input: {
      readonly webhookId: string;
      readonly event: string;
      readonly payload: JsonObject;
    }) => {
      calls.push(input.webhookId);
      return Promise.resolve(enqueue(input.webhookId));
    },
  };
}

describe("dispatchWebhookEvent", () => {
  it("queues one delivery per subscribed active webhook", async () => {
    const repository = store([{ id: "webhook-1" }, { id: "webhook-2" }], (webhookId) => ({
      ...delivery,
      webhookId,
    }));

    const queued = await dispatchWebhookEvent({
      repository,
      event: "time_entry.created",
      payload: { id: "entry-1" },
    });

    expect(queued).toBe(2);
    expect(repository.calls).toEqual(["webhook-1", "webhook-2"]);
  });

  it("skips a paused webhook that the repository refuses to enqueue", async () => {
    const repository = store([{ id: "webhook-1" }], () => null);

    const queued = await dispatchWebhookEvent({
      repository,
      event: "time_entry.created",
      payload: { id: "entry-1" },
    });

    expect(queued).toBe(0);
  });

  it("does nothing when no webhook subscribes to the event", async () => {
    const repository = store([], () => delivery);

    const queued = await dispatchWebhookEvent({
      repository,
      event: "invoice.issued",
      payload: { id: "invoice-1" },
    });

    expect(queued).toBe(0);
    expect(repository.calls).toEqual([]);
  });
});
