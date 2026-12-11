# @fairhour/db

## 0.1.0

### Minor Changes

- [#226](https://github.com/fabiovincenzi/fairhour/pull/226) [`7f9b552`](https://github.com/fabiovincenzi/fairhour/commit/7f9b5528c602f5039da463257b154d66446716b1) Thanks [@fabiovincenzi](https://github.com/fabiovincenzi)! - Add outgoing webhooks: workspace managers can register HTTPS endpoints for time-entry and invoice events, receive a one-time HMAC signing secret and inspect the delivery log. Deliveries carry a timestamped signature with replay protection, retry with exponential backoff, and refuse private network targets. The delivery secret is encrypted at rest.

- [#225](https://github.com/fabiovincenzi/fairhour/pull/225) [`36d9a9c`](https://github.com/fabiovincenzi/fairhour/commit/36d9a9c6161bdee92da995358c11e6c031aa3b28) Thanks [@fabiovincenzi](https://github.com/fabiovincenzi)! - Add personal access tokens: users create scoped tokens (read, write) with an optional expiry, see the secret once, and revoke them later. Only a SHA-256 hash and a display prefix are stored, authentication records the last-used time, and tokens stay personal to their creator and workspace. The API-token settings page lists and manages the tokens.

- [#194](https://github.com/fabiovincenzi/fairhour/pull/194) [`b3776ed`](https://github.com/fabiovincenzi/fairhour/commit/b3776ed95927dec27fc0bf0a153d5e30db7c96f8) Thanks [@fabiovincenzi](https://github.com/fabiovincenzi)! - Add the workspace-scoped repositories for clients, projects, tasks and tags: validated create and update inputs, listing with search and cursor pagination, archive and restore, hard delete with referenced-row and conflict errors, and a transactional task reorder. Archived rows are hidden from the default listings, and the integration suite proves tenant isolation with the shared kit.

- [#176](https://github.com/fabiovincenzi/fairhour/pull/176) [`ea066da`](https://github.com/fabiovincenzi/fairhour/commit/ea066da87d37a4a0a6151c9e1ddca83a724619fb) Thanks [@fabiovincenzi](https://github.com/fabiovincenzi)! - Add the core domain schema and its first migration: workspaces and memberships, clients, projects,
  tasks, tags, time entries with tag and invoice provenance, rates, budgets, expenses, tax profiles,
  invoices with their immutable computation snapshots, audit log, share links, API tokens, webhooks
  and the Better Auth tables. Tenant tables enforce composite foreign keys and the database enforces
  one running timer per user, immutable issued invoices and an append-only audit log.

- [#199](https://github.com/fabiovincenzi/fairhour/pull/199) [`151df97`](https://github.com/fabiovincenzi/fairhour/commit/151df97da4228b6f01f7f16435b56dbc54c12605) Thanks [@fabiovincenzi](https://github.com/fabiovincenzi)! - Add workspace-scoped repositories for rates, budgets, expenses and mileage. Rates support the four
  target scopes and resolve through `resolveRate`; budgets store hours or money with exact thresholds;
  expenses round-trip exact decimals and bigint money and map to invoice `ExtraLine` values. Every
  repository is tenant-isolated and validated with zod at its boundary.

- [#212](https://github.com/fabiovincenzi/fairhour/pull/212) [`84a3cbb`](https://github.com/fabiovincenzi/fairhour/commit/84a3cbbee8f1de76f9f9a93f172601326bc739be) Thanks [@fabiovincenzi](https://github.com/fabiovincenzi)! - Add passkeys (WebAuthn) through Better Auth's passkey plugin: users can register, list and remove passkeys in account settings and sign in without email on supported browsers. The database gains a `passkeys` table with its migration.

### Patch Changes

- Updated dependencies [[`9ca2ccd`](https://github.com/fabiovincenzi/fairhour/commit/9ca2ccd94945cb4e0a1ac629082b3d0d23a34159), [`3c63aa6`](https://github.com/fabiovincenzi/fairhour/commit/3c63aa60369922c8c8df872e1dbb566e21041eae)]:
  - @fairhour/core@0.2.0
