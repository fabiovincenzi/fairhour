---
title: Webhooks
description: Verify signed Fairhour webhook deliveries, reject replays and handle retries.
sidebar:
  order: 3
---

Fairhour can notify your systems when something happens. Add a webhook in the workspace settings
under **Settings → Webhooks** (`/settings/webhooks`), choose the events to receive and keep the
signing secret; deliveries are HTTP `POST` requests with a JSON body. The same page shows the
delivery log, lets you pause, edit or archive a webhook and rotate its signing secret. Owners and
admins manage webhooks; see [workspace settings](/fairhour/guides/workspace-settings/#webhooks).

## Events

- `time_entry.created`
- `time_entry.updated`
- `time_entry.deleted`
- `invoice.created`
- `invoice.computed`
- `invoice.issued`

Each delivery carries the event name in `X-Fairhour-Event` and a JSON body that describes the
change. Treat the body as the source of truth and fetch the resource if you need its current state.

## Headers

- `X-Fairhour-Signature`: `t=<Unix seconds>,v1=<hex HMAC-SHA256>`.
- `X-Fairhour-Timestamp`: the same Unix timestamp in seconds.
- `X-Fairhour-Delivery`: the unique delivery id, stable across retries.
- `X-Fairhour-Event`: the event name, for example `time_entry.created`.
- `Content-Type`: `application/json; charset=utf-8`.

A delivery to your endpoint looks like this:

```bash
curl --request POST \
  --url "https://example.com/hooks/fairhour" \
  --header "Content-Type: application/json" \
  --header "X-Fairhour-Event: time_entry.created" \
  --header "X-Fairhour-Delivery: 11111111-1111-4111-8111-111111111111" \
  --header "X-Fairhour-Timestamp: 1760000000" \
  --header "X-Fairhour-Signature: t=1760000000,v1=…" \
  --data '{"id":"22222222-2222-4222-8222-222222222222"}'
```

## Verify the signature

The signed message is the UTF-8 string `<timestamp>.<raw request body>`, keyed with the webhook
signing secret and hashed with HMAC-SHA256. The timestamp is part of the message, so it cannot be
changed without breaking the signature.

1. Read `t` and `v1` from `X-Fairhour-Signature`.
2. Reject the delivery when the timestamp is more than five minutes away from your clock, in the
   past or the future. This is the replay window.
3. Compute `HMAC-SHA256(secret, "<timestamp>.<raw body>")` and compare it in constant time with
   `v1`.
4. Treat `X-Fairhour-Delivery` as an idempotency key: retries reuse it, so answer `2xx` without
   processing an event you have already accepted.

Verify the raw body **before** parsing it. In TypeScript with the Node.js runtime:

```ts
import { createHmac, timingSafeEqual } from "node:crypto";

const REPLAY_WINDOW_SECONDS = 5 * 60;

function verifySignature(
  secret: string,
  signature: string,
  rawBody: string,
  now = Date.now(),
): boolean {
  const parts = new Map(
    signature.split(",").map((part) => {
      const separator = part.indexOf("=");
      return [part.slice(0, separator), part.slice(separator + 1)];
    }),
  );
  const timestamp = Number(parts.get("t"));
  const received = parts.get("v1") ?? "";
  if (!Number.isInteger(timestamp)) return false;
  if (Math.abs(Math.floor(now / 1000) - timestamp) > REPLAY_WINDOW_SECONDS) return false;

  const expected = createHmac("sha256", secret)
    .update(`${timestamp}.${rawBody}`, "utf8")
    .digest("hex");
  const expectedBytes = Buffer.from(expected, "hex");
  const receivedBytes = Buffer.from(received, "hex");
  return (
    expectedBytes.length === receivedBytes.length && timingSafeEqual(expectedBytes, receivedBytes)
  );
}
```

Reject a malformed header, a timestamp outside the window and a signature mismatch. Keep the
signing secret server-side and compare it with a constant-time function, not `===`.

## Retries and backoff

The first attempt runs immediately. Network errors, timeouts, `408`, `425`, `429` and `5xx` answers
are retried with exponential backoff: 30 seconds, 1 minute, 2 minutes, 4 minutes and 8 minutes,
capped at one hour. The initial attempt plus five retries make six attempts; other `4xx` answers
are final. A longer `Retry-After` response header is honoured.

A delivery is successful when your endpoint answers `2xx`. The delivery log in the webhook settings
shows the status, an excerpt of the response and the next retry instant. Answer quickly and move the
work to a queue if it takes time.

## Security

- Targets must be public **HTTPS** URLs without credentials or a fragment.
- Fairhour resolves the host before every attempt and refuses loopback, private, link-local,
  multicast and documentation addresses. Redirects are not followed, so a public endpoint cannot
  bounce a request into an internal network.
- The signing secret is shown once and stored encrypted; rotate it if it may have leaked.
