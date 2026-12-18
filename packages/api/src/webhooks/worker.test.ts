import type { ClaimedWebhookDelivery, WebhookDelivery, WebhookDeliveryResult } from "@fairhour/db";
import { describe, expect, it, vi } from "vitest";
import {
  runWebhookDeliveryCycle,
  WEBHOOK_WORKER_BATCH_SIZE,
  type WebhookDeliveryWorkerStore,
} from "./worker.ts";

const now = new Date("2026-01-01T00:00:00.000Z");
const resolvePublic = () => Promise.resolve([{ address: "93.184.216.34", family: 4 }]);

const delivery: WebhookDelivery = {
  id: "delivery-1",
  workspaceId: "workspace-1",
  webhookId: "webhook-1",
  event: "time_entry.created",
  payload: { id: "entry-1" },
  status: "delivering",
  attempts: 1,
  nextAttemptAt: null,
  lastAttemptAt: now.toISOString(),
  responseStatus: null,
  responseExcerpt: null,
  lastError: null,
  createdAt: now.toISOString(),
  deliveredAt: null,
};

const claimed: ClaimedWebhookDelivery = {
  delivery,
  webhook: {
    id: "webhook-1",
    workspaceId: "workspace-1",
    url: "https://example.com/hook",
    active: true,
    archivedAt: null,
  },
};

function storeWith(items: readonly ClaimedWebhookDelivery[]): {
  readonly store: WebhookDeliveryWorkerStore;
  readonly claimDue: ReturnType<typeof vi.fn>;
} {
  const claimDue = vi.fn(() => Promise.resolve(items));
  return {
    claimDue,
    store: {
      claimDue,
      getSigningSecret: () => Promise.resolve("whsec_test-secret"),
      markDelivery: (_workspaceId: string, _id: string, result: WebhookDeliveryResult) =>
        Promise.resolve({ ...delivery, status: result.status }),
    },
  };
}

describe("runWebhookDeliveryCycle", () => {
  it("claims and processes the due deliveries", async () => {
    const { store, claimDue } = storeWith([claimed]);
    const processed = await runWebhookDeliveryCycle({
      store,
      now,
      fetchImpl: () => Promise.resolve(new Response("ok", { status: 200 })),
      resolveHost: resolvePublic,
    });

    expect(processed).toBe(1);
    expect(claimDue).toHaveBeenCalledWith(now, WEBHOOK_WORKER_BATCH_SIZE);
  });

  it("returns zero when nothing is due", async () => {
    const { store } = storeWith([]);
    const processed = await runWebhookDeliveryCycle({
      store,
      now,
      fetchImpl: () => Promise.resolve(new Response("ok", { status: 200 })),
      resolveHost: resolvePublic,
    });

    expect(processed).toBe(0);
  });

  it("uses the current time and an explicit batch size by default", async () => {
    const { store, claimDue } = storeWith([]);
    await runWebhookDeliveryCycle({ store, batchSize: 5 });

    const [claimedAt, limit] = claimDue.mock.calls[0] as [Date, number];
    expect(claimedAt).toBeInstanceOf(Date);
    expect(limit).toBe(5);
  });

  it("reports a delivery failure and keeps the cycle alive", async () => {
    const onError = vi.fn();
    const store: WebhookDeliveryWorkerStore = {
      claimDue: () => Promise.resolve([claimed]),
      getSigningSecret: () => Promise.reject(new Error("the queue is unreachable")),
      markDelivery: (_workspaceId: string, _id: string, result: WebhookDeliveryResult) =>
        Promise.resolve({ ...delivery, status: result.status }),
    };

    const processed = await runWebhookDeliveryCycle({
      store,
      now,
      onError,
      fetchImpl: () => Promise.resolve(new Response("ok", { status: 200 })),
      resolveHost: resolvePublic,
    });

    expect(processed).toBe(0);
    expect(onError).toHaveBeenCalledOnce();
  });

  it("swallows a delivery failure when no error handler is given", async () => {
    const store: WebhookDeliveryWorkerStore = {
      claimDue: () => Promise.resolve([claimed]),
      getSigningSecret: () => Promise.reject(new Error("the queue is unreachable")),
      markDelivery: (_workspaceId: string, _id: string, result: WebhookDeliveryResult) =>
        Promise.resolve({ ...delivery, status: result.status }),
    };

    await expect(
      runWebhookDeliveryCycle({
        store,
        now,
        fetchImpl: () => Promise.resolve(new Response("ok", { status: 200 })),
        resolveHost: resolvePublic,
      }),
    ).resolves.toBe(0);
  });
});
