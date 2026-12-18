import type { WebhookDelivery, WebhookDeliveryResult } from "@fairhour/db";
import { describe, expect, it } from "vitest";
import {
  backoffDelayMs,
  deliverWebhook,
  isRetryableWebhookStatus,
  MAX_WEBHOOK_ATTEMPTS,
  pinnedLookup,
  processWebhookDelivery,
  WEBHOOK_RESPONSE_EXCERPT_LIMIT,
} from "./delivery.ts";
import {
  verifyWebhookSignature,
  WEBHOOK_DELIVERY_HEADER,
  WEBHOOK_EVENT_HEADER,
  WEBHOOK_SIGNATURE_HEADER,
} from "./signature.ts";

interface CapturedRequest {
  readonly input: string | URL | Request;
  readonly init: RequestInit | undefined;
}

function jsonResponse(status: number, body = "ok", headers?: Record<string, string>): Response {
  return new Response(body, { status, ...(headers === undefined ? {} : { headers }) });
}

const target = {
  id: "webhook-1",
  url: "https://example.com/hook",
  secret: "whsec_test-secret",
};
const delivery = {
  id: "delivery-1",
  event: "time_entry.created",
  payload: { id: "entry-1" },
  attempts: 0,
};
const now = new Date("2026-01-01T00:00:00.000Z");
const resolvePublic = () => Promise.resolve([{ address: "93.184.216.34", family: 4 }]);

describe("retry policy", () => {
  it("doubles the delay and caps it at an hour", () => {
    expect(backoffDelayMs(1)).toBe(30_000);
    expect(backoffDelayMs(2)).toBe(60_000);
    expect(backoffDelayMs(3)).toBe(120_000);
    expect(backoffDelayMs(10)).toBe(60 * 60 * 1000);
  });

  it("retries only timeouts, rate limits and server failures", () => {
    for (const status of [408, 425, 429, 500, 502, 503]) {
      expect(isRetryableWebhookStatus(status)).toBe(true);
    }
    for (const status of [200, 201, 400, 401, 403, 404, 409, 410, 422]) {
      expect(isRetryableWebhookStatus(status)).toBe(false);
    }
  });
});

describe("pinnedLookup", () => {
  it("returns only the validated addresses", () => {
    const addresses = [
      { address: "93.184.216.34", family: 4 },
      { address: "2606:4700:4700::1111", family: 6 },
    ];
    const lookup = pinnedLookup(addresses);

    lookup("example.com", { all: true }, (error, resolved) => {
      expect(error).toBeNull();
      expect(resolved).toEqual(addresses);
    });

    lookup("example.com", { all: false }, (error, resolved, family) => {
      expect(error).toBeNull();
      expect(resolved).toBe("93.184.216.34");
      expect(family).toBe(4);
    });
  });

  it("reports an error for an empty address list", () => {
    const lookup = pinnedLookup([]);
    lookup("example.com", { all: false }, (error) => {
      expect(error).toBeInstanceOf(Error);
    });
  });
});

describe("deliverWebhook", () => {
  it("sends a signed POST and reports success", async () => {
    const requests: CapturedRequest[] = [];
    const fetchImpl: typeof fetch = (input, init) => {
      requests.push({ input, init });
      return Promise.resolve(jsonResponse(200, "accepted"));
    };

    const outcome = await deliverWebhook({
      target,
      delivery,
      now,
      fetchImpl,
      resolveHost: resolvePublic,
    });

    expect(outcome).toMatchObject({
      status: "succeeded",
      responseStatus: 200,
      responseExcerpt: "accepted",
      error: null,
      nextAttemptAt: null,
    });

    const request = requests[0];
    expect(request?.input).toBeInstanceOf(URL);
    expect((request?.input as URL).href).toBe("https://example.com/hook");
    expect(request?.init?.method).toBe("POST");
    expect(request?.init?.body).toBe(JSON.stringify(delivery.payload));
    const sentBody = request?.init?.body;
    expect(typeof sentBody).toBe("string");
    const body = sentBody as string;
    const headers = request?.init?.headers as Record<string, string>;
    expect(headers[WEBHOOK_EVENT_HEADER]).toBe("time_entry.created");
    expect(headers[WEBHOOK_DELIVERY_HEADER]).toBe("delivery-1");
    expect(
      verifyWebhookSignature({
        signature: headers[WEBHOOK_SIGNATURE_HEADER] ?? "",
        secret: target.secret,
        body,
        now,
      }),
    ).toBe(true);
  });

  it("schedules an exponential retry for a server failure", async () => {
    const outcome = await deliverWebhook({
      target,
      delivery,
      now,
      fetchImpl: () => Promise.resolve(jsonResponse(503, "unavailable")),
      resolveHost: resolvePublic,
    });

    expect(outcome.status).toBe("failed");
    expect(outcome.responseStatus).toBe(503);
    expect(outcome.error).toContain("503");
    expect(outcome.nextAttemptAt?.toISOString()).toBe("2026-01-01T00:00:30.000Z");
  });

  it("does not retry a client error", async () => {
    const outcome = await deliverWebhook({
      target,
      delivery,
      now,
      fetchImpl: () => Promise.resolve(jsonResponse(404, "missing")),
      resolveHost: resolvePublic,
    });

    expect(outcome.status).toBe("failed");
    expect(outcome.responseStatus).toBe(404);
    expect(outcome.nextAttemptAt).toBeNull();
  });

  it("stops retrying once the attempt budget is exhausted", async () => {
    const outcome = await deliverWebhook({
      target,
      delivery: { ...delivery, attempts: MAX_WEBHOOK_ATTEMPTS - 1 },
      now,
      fetchImpl: () => Promise.resolve(jsonResponse(500)),
      resolveHost: resolvePublic,
    });

    expect(outcome.status).toBe("failed");
    expect(outcome.nextAttemptAt).toBeNull();
  });

  it("honours a longer Retry-After header", async () => {
    const outcome = await deliverWebhook({
      target,
      delivery,
      now,
      fetchImpl: () => Promise.resolve(jsonResponse(429, "slow down", { "retry-after": "120" })),
      resolveHost: resolvePublic,
    });

    expect(outcome.nextAttemptAt?.toISOString()).toBe("2026-01-01T00:02:00.000Z");
  });

  it("honours a future Retry-After HTTP date using the injected clock", async () => {
    const outcome = await deliverWebhook({
      target,
      delivery,
      now,
      fetchImpl: () =>
        Promise.resolve(
          jsonResponse(429, "slow down", { "retry-after": "Thu, 01 Jan 2026 00:05:00 GMT" }),
        ),
      resolveHost: resolvePublic,
    });

    expect(outcome.nextAttemptAt?.toISOString()).toBe("2026-01-01T00:05:00.000Z");
  });

  it("retries a network failure and truncates a long response excerpt", async () => {
    const network = await deliverWebhook({
      target,
      delivery,
      now,
      fetchImpl: () => Promise.reject(new Error("connection reset")),
      resolveHost: resolvePublic,
    });
    expect(network.status).toBe("failed");
    expect(network.error).toContain("connection reset");
    expect(network.nextAttemptAt).not.toBeNull();

    const long = await deliverWebhook({
      target,
      delivery,
      now,
      fetchImpl: () => Promise.resolve(jsonResponse(200, "x".repeat(5_000))),
      resolveHost: resolvePublic,
    });
    expect(long.responseExcerpt).toHaveLength(WEBHOOK_RESPONSE_EXCERPT_LIMIT);
  });

  it("handles an empty body and an unreadable body", async () => {
    const empty = await deliverWebhook({
      target,
      delivery,
      now,
      fetchImpl: () => Promise.resolve(new Response(null, { status: 200 })),
      resolveHost: resolvePublic,
    });
    expect(empty.status).toBe("succeeded");
    expect(empty.responseExcerpt).toBeNull();

    const unreadable = await deliverWebhook({
      target,
      delivery,
      now,
      fetchImpl: () =>
        Promise.resolve({
          ok: true,
          status: 200,
          headers: new Headers(),
          text: () => Promise.reject(new Error("body is gone")),
        } as unknown as Response),
      resolveHost: resolvePublic,
    });
    expect(unreadable.status).toBe("succeeded");
    expect(unreadable.responseExcerpt).toBeNull();
  });

  it("ignores a malformed or past Retry-After date", async () => {
    const malformed = await deliverWebhook({
      target,
      delivery,
      now,
      fetchImpl: () =>
        Promise.resolve(jsonResponse(429, "slow down", { "retry-after": "not a date" })),
      resolveHost: resolvePublic,
    });
    expect(malformed.nextAttemptAt?.toISOString()).toBe("2026-01-01T00:00:30.000Z");

    const past = await deliverWebhook({
      target,
      delivery,
      now,
      fetchImpl: () =>
        Promise.resolve(
          jsonResponse(429, "slow down", {
            "retry-after": "Wed, 21 Oct 2015 07:28:00 GMT",
          }),
        ),
      resolveHost: resolvePublic,
    });
    expect(past.nextAttemptAt?.toISOString()).toBe("2026-01-01T00:00:30.000Z");
  });

  it("pins the connection to the validated addresses", async () => {
    const requests: CapturedRequest[] = [];
    const fetchImpl: typeof fetch = (input, init) => {
      requests.push({ input, init });
      return Promise.resolve(jsonResponse(200));
    };

    await deliverWebhook({ target, delivery, now, fetchImpl, resolveHost: resolvePublic });

    const request = requests[0];
    expect(request?.init?.dispatcher).toBeDefined();
    expect((request?.input as URL).href).toBe("https://example.com/hook");
  });

  it("refuses a private target before the request is sent", async () => {
    let calls = 0;
    const outcome = await deliverWebhook({
      target: { ...target, url: "https://127.0.0.1/hook" },
      delivery,
      now,
      fetchImpl: () => {
        calls += 1;
        return Promise.resolve(jsonResponse(200));
      },
      resolveHost: resolvePublic,
    });

    expect(calls).toBe(0);
    expect(outcome.status).toBe("failed");
    expect(outcome.nextAttemptAt).not.toBeNull();
  });
});

describe("processWebhookDelivery", () => {
  const stored = {
    id: "delivery-1",
    workspaceId: "workspace-1",
    webhookId: "webhook-1",
    event: "time_entry.created",
    payload: { id: "entry-1" },
    status: "pending",
    attempts: 0,
    nextAttemptAt: now.toISOString(),
    lastAttemptAt: null,
    responseStatus: null,
    responseExcerpt: null,
    lastError: null,
    createdAt: now.toISOString(),
    deliveredAt: null,
  } satisfies WebhookDelivery;

  function fakeStore(secret: string | null): {
    readonly marks: WebhookDeliveryResult[];
    readonly getSigningSecret: (id: string) => Promise<string | null>;
    readonly markDelivery: (id: string, result: WebhookDeliveryResult) => Promise<WebhookDelivery>;
  } {
    const marks: WebhookDeliveryResult[] = [];
    return {
      marks,
      getSigningSecret: () => Promise.resolve(secret),
      markDelivery: (_id, result) => {
        marks.push(result);
        return Promise.resolve({ ...stored, status: result.status });
      },
    };
  }

  it("records the attempt and the successful outcome", async () => {
    const store = fakeStore(target.secret);
    const result = await processWebhookDelivery({
      repository: store,
      webhook: { id: target.id, url: target.url },
      delivery: stored,
      now,
      fetchImpl: () => Promise.resolve(jsonResponse(200)),
      resolveHost: resolvePublic,
    });

    expect(store.marks.map((mark) => mark.status)).toEqual(["delivering", "succeeded"]);
    expect(result.status).toBe("succeeded");
  });

  it("fails permanently when the webhook no longer has a secret", async () => {
    const store = fakeStore(null);
    const result = await processWebhookDelivery({
      repository: store,
      webhook: { id: target.id, url: target.url },
      delivery: stored,
      now,
    });

    expect(store.marks).toHaveLength(2);
    expect(store.marks[1]).toMatchObject({
      status: "failed",
      error: "The webhook no longer exists",
    });
    expect(result.status).toBe("failed");
  });

  it("does not send to a paused webhook", async () => {
    const store = fakeStore(target.secret);
    let calls = 0;
    const result = await processWebhookDelivery({
      repository: store,
      webhook: { id: target.id, url: target.url, active: false },
      delivery: stored,
      now,
      fetchImpl: () => {
        calls += 1;
        return Promise.resolve(jsonResponse(200));
      },
      resolveHost: resolvePublic,
    });

    expect(calls).toBe(0);
    expect(store.marks).toEqual([
      { status: "failed", at: now.toISOString(), error: "The webhook is paused" },
    ]);
    expect(result.status).toBe("failed");
  });
});
