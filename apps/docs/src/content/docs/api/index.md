---
title: API
description: The Fairhour public REST API v1, its authentication, webhooks and reference.
sidebar:
  label: Overview
  order: 1
---

The public REST API lives under `/api/v1` and is described by an **OpenAPI 3.1** document generated
from the same zod schemas that validate the data in the app. The server publishes that document at
`/api/v1/openapi.json`, and the [reference](/fairhour/api/clients/) on this site is rendered from
the same snapshot, so the contract and the server cannot drift.

:::caution[In development]
The REST API v1 is available. Personal access tokens and outgoing webhooks are part of the v0.7
milestone and are still in development; their guides describe the contract they will ship with.
:::

Fairhour has two API surfaces:

- **tRPC**, which serves the web app and the desktop companion. It is an internal contract and may
  change in any release, so do not build on it.
- The **public REST API**, versioned under `/api/v1`, which is the one for you.

## Base URL

Replace `https://fairhour.example` with the address of your instance:

```text
https://fairhour.example/api/v1
```

## Reference

One page per resource, with parameters, request bodies and examples in curl and TypeScript:

- [Clients](/fairhour/api/clients/)
- [Projects](/fairhour/api/projects/)
- [Tasks](/fairhour/api/tasks/)
- [Time entries](/fairhour/api/time-entries/)
- [Reports](/fairhour/api/reports/)
- [Invoices](/fairhour/api/invoices/)
- [Meta](/fairhour/api/meta/)

## Authentication

Every operation except `GET /api/v1/openapi.json` needs a token. Integrations send a personal
access token as `Authorization: Bearer fh_…`; see [Authentication](/fairhour/api/authentication/)
for the token lifecycle, the header and the error responses.

## Webhooks

Fairhour notifies your systems when something changes, for example `time_entry.created`,
`time_entry.updated` and `invoice.computed`. Deliveries are signed, retried with backoff and
protected against server-side request forgery; see [Webhooks](/fairhour/api/webhooks/) for the
headers, signature verification and replay protection.

## Conventions

- **Money is never a JSON number.** Amounts travel as decimal strings and are parsed exactly, as
  described in [ADR-0003](/fairhour/adr/0003-money-representation/).
- **Cursor pagination.** Collection endpoints accept `limit` and `cursor` and return `items` plus
  `nextCursor`; pass the cursor back to get the next page.
- **Errors** use [RFC 9457](https://www.rfc-editor.org/rfc/rfc9457) `application/problem+json`
  bodies with a stable `type`, a `title`, a `status` and, for validation failures, an `errors`
  array of JSON Pointers.
- **Rate limits** apply per token; the `RATE_LIMIT_API_*` variables in the
  [environment variable reference](/fairhour/self-hosting/environment-variables/) set the budget,
  and a blocked request answers `429` with `Retry-After` and `RateLimit-*` headers.
- **Workspaces.** A token belongs to one workspace, so the API always reads and writes that
  workspace's data; it never accepts a workspace id from the request.
