# Outgoing webhooks

Fairhour sends a `POST` request with a JSON body to every active webhook subscribed to an event.
The delivery log records the HTTP status, an excerpt of the response and the next retry instant.

## Signature and replay protection

Every request carries:

| Header                 | Meaning                                          |
| ---------------------- | ------------------------------------------------ |
| `X-Fairhour-Signature` | `t=<Unix seconds>,v1=<hex HMAC-SHA256>`          |
| `X-Fairhour-Timestamp` | The same Unix timestamp, in seconds              |
| `X-Fairhour-Delivery`  | The unique delivery id, stable across retries    |
| `X-Fairhour-Event`     | The event name, for example `time_entry.created` |

The signed message is the UTF-8 string `<timestamp>.<raw request body>`, keyed with the webhook
signing secret. The timestamp is part of the signature, so it cannot be changed without breaking
the HMAC.

To verify a delivery:

1. Read the timestamp and `v1` value from `X-Fairhour-Signature`.
2. Reject it when it is more than five minutes away from your clock (past **or** future). This is
   the replay window: a captured request stops being valid quickly.
3. Compute `HMAC-SHA256(secret, "<timestamp>.<body>")` and compare it in constant time.
4. Treat `X-Fairhour-Delivery` as an idempotency key. Retries reuse it, so if you have already
   accepted that id, answer `2xx` without processing the event again. Together with the timestamp
   window this prevents a captured request from being replayed successfully.

See `packages/api/src/webhooks/signature.ts` for the reference implementation
(`signWebhookPayload` and `verifyWebhookSignature`).

The signing secret is shown once and stored only as AES-256-GCM ciphertext, encrypted with a key
derived from `BETTER_AUTH_SECRET`.

## Retries and backoff

The first attempt runs immediately. Retryable failures (network errors, timeouts, `408`, `425`,
`429`, `5xx`) are retried with exponential backoff: 30 seconds, 1 minute, 2 minutes, 4 minutes and
8 minutes, capped at one hour. The initial attempt plus five retries make six attempts. Other
`4xx` answers are terminal. A `Retry-After` response header is honoured when it asks for a longer
wait.

## Delivery worker and paused webhooks

The host process runs `runWebhookDeliveryCycle` on an interval. Each cycle calls
`WebhookDeliveryQueue.claimDue` to atomically claim pending rows whose `next_attempt_at` is due
(`SKIP LOCKED`, so several workers can run), then calls `processWebhookDelivery` for every claimed
row. The next cycle picks up retries because `markDelivery` puts a retryable failure back to
`pending` with its backoff instant. A row stranded in `delivering` (a worker that crashed after
claiming) is reset to `pending` once its lease expires, so it is delivered again.
`dispatchWebhookEvent` fans a domain event out to the active webhooks subscribed to it.

A paused (`active = false`) or archived webhook receives no events: `enqueueDelivery` inserts
nothing for it, and the worker only claims deliveries of active, non-archived webhooks.

## SSRF protection

Targets must be public HTTPS URLs without credentials or a fragment. Before every attempt the
host is resolved and every answer is checked; loopback, private, link-local, multicast and
documentation ranges are refused. The connection is then pinned to those validated addresses (the
host name is never resolved a second time), so a rebinding domain cannot answer with a public
address during validation and a private one when the request is sent. Redirects are not followed,
so a public endpoint cannot bounce the request into an internal network.
