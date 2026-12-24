---
title: Workspace settings and integrations
description: Configure the workspace tax profile, create personal access tokens and manage outgoing webhooks.
sidebar:
  order: 8
---

The **Settings** area holds the workspace tax profile and the integration settings. Some pages are
opened directly by their address:

| Page        | Address              | Who can use it                                  |
| ----------- | -------------------- | ----------------------------------------------- |
| Tax profile | `/settings/tax`      | Owners (billing settings)                       |
| API tokens  | `/settings/tokens`   | Signed-in members manage their own tokens       |
| Webhooks    | `/settings/webhooks` | Owners and admins (workspace update permission) |

Account profile, language, time zone and passkeys live on the
[account page](/fairhour/guides/account-and-preferences/).

## Tax profile

The workspace has a default **tax profile** that every invoice uses. On `/settings/tax`:

1. Pick an installed **tax pack**. Each option shows its country flag (or a globe for the generic
   pack), name and description. Italy (`it`) covers forfettario and ordinario; the generic pack
   covers a configurable tax or no tax for any country.
2. Fill in the configuration form generated from the pack's schema. The form validates values
   inline; for a fresh pack it starts from the schema defaults.
3. Save the configuration. Every new preview and invoice uses it immediately; invoices already
   saved keep their immutable snapshot and are not changed.

Only an owner can change the tax profile. What each option means is documented in the
[tax pack documentation](/fairhour/tax-packs/): the [Italy pack](/fairhour/tax-packs/it/) and the
[generic pack](/fairhour/tax-packs/generic/).

## API tokens

Personal access tokens let scripts, integrations and the desktop app call the public REST API on
your behalf in this workspace. On `/settings/tokens`:

1. Choose a **name**, one or both **scopes** (`read` fetches data, `write` can also create, update
   and delete) and an optional **expiry date** (the token stops working at the end of that day,
   UTC).
2. Create the token and copy it immediately: it is shown **only once**. Fairhour stores a SHA-256
   hash and a non-secret display prefix such as `fh_7c2a1b9d`.
3. The list shows each token's scopes, expiry and last use. **Revoke** stops it on the next
   request.

A token belongs to one workspace and one user. Keep it in a secret manager, never in a repository
or browser code. See [API authentication](/fairhour/api/authentication/) for how to send it and the
error responses.

## Webhooks

Outgoing webhooks notify your systems when data changes. On `/settings/webhooks`:

1. Add an endpoint with a name, a public **HTTPS URL** and at least one **event**. Available
   events: `time_entry.created`, `time_entry.updated`, `time_entry.deleted`, `invoice.created`,
   `invoice.computed` and `invoice.issued`.
2. Copy the **signing secret** shown once after creation. Keep it server-side; use **Rotate
   secret** if it may have leaked.
3. Pause a webhook with **Active**, edit its endpoint or events, or archive it. Paused and
   archived webhooks receive no events.
4. Open **Show deliveries** to see each delivery's status, HTTP response, attempt count, last
   attempt, next retry and error.

Fairhour refuses loopback, private and local addresses and does not follow redirects. Deliveries
are signed and retried with backoff; see [webhooks](/fairhour/api/webhooks/) for the headers,
signature verification and replay protection.

In demo mode destructive settings (API token changes, webhook changes, passkey management and
account deletion) are refused; normal workspace data still works
([public demo](/fairhour/self-hosting/demo/)).
