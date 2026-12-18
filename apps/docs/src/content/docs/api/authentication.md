---
title: Authentication
description: Personal access tokens and the Authorization header of the Fairhour public REST API.
sidebar:
  order: 2
---

Every public API operation except `GET /api/v1/openapi.json` needs a token. Integrations send a
**personal access token** in the `Authorization` header:

```http
Authorization: Bearer fh_7c2a1b9d_…
```

:::caution[In development]
Personal access tokens are part of the v0.7 milestone and are still in development. Until they
ship, the public API accepts the session cookie of the web app, which the app itself uses; do not
build an integration on that cookie. The token contract below is what the API will use.
:::

## Create and manage tokens

Create tokens in the workspace settings under **API tokens**.

- A token has a **scope**, `read` or `write`, and an optional **expiry**. A `read` token can call
  every `GET` operation; a `write` token can also create, update and delete.
- It is **shown once**, when you create or rotate it. Fairhour stores only a SHA-256 hash, plus a
  non-secret display prefix (for example `fh_7c2a1b9d`) and the time it was last used, so a leaked
  database does not leak tokens.
- A token belongs to **one workspace**, so every request reads and writes that workspace's data.
- Revoke a token in the same settings page; revocation takes effect on the next request.

Keep the token in an environment variable or a secret manager; never commit it to a repository or
put it in browser code.

## Send a request

Replace `https://fairhour.example` with the address of your instance.

```bash
export FAIRHOUR_URL="https://fairhour.example"
export FAIRHOUR_TOKEN="fh_7c2a1b9d_…"

curl --request GET \
  --url "$FAIRHOUR_URL/api/v1/clients?limit=50" \
  --header "Authorization: Bearer $FAIRHOUR_TOKEN"
```

The same request with `fetch` in TypeScript:

```ts
const baseUrl = process.env.FAIRHOUR_URL ?? "https://fairhour.example";
const token = process.env.FAIRHOUR_TOKEN;

const response = await fetch(`${baseUrl}/api/v1/clients?limit=50`, {
  headers: { authorization: `Bearer ${token}` },
});
if (!response.ok) {
  throw new Error(`Fairhour answered ${response.status}: ${await response.text()}`);
}

const page = (await response.json()) as unknown;
console.log(page);
```

A write request uses the same header and sends a JSON body:

```bash
curl --request POST \
  --url "$FAIRHOUR_URL/api/v1/clients" \
  --header "Authorization: Bearer $FAIRHOUR_TOKEN" \
  --header "Content-Type: application/json" \
  --data @client.json
```

## Errors

Authentication failures use the API's [problem details](/fairhour/api/#conventions) format
(`application/problem+json`):

- `401` when the token is missing, malformed, revoked or expired.
- `403` when the token's scope or the caller's workspace role does not allow the operation.
- `429` when the token exceeds its rate limit; read `Retry-After` and the `RateLimit-*` headers.

```json
{
  "type": "https://fairhour.dev/problems/unauthorized",
  "title": "Unauthorized",
  "status": 401,
  "detail": "Authentication required",
  "instance": "/api/v1/clients"
}
```
