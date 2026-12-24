# @fairhour/db

## 0.1.0

### Minor Changes

- [#211](https://github.com/fabiovincenzi/fairhour/pull/211) [`7c79d72`](https://github.com/fabiovincenzi/fairhour/commit/7c79d72b24f81b08d3f485141eae5ccc44f6d2f2) Thanks [@fabiovincenzi](https://github.com/fabiovincenzi)! - Add account-wide GDPR tools: a versioned JSON export of the user's profile, workspaces and records (`gdpr.exportData`) and an explicit-confirmation account deletion (`gdpr.deleteAccount`) that anonymizes personal data while retaining the invoices tax law requires. The `@fairhour/db` package gains the `GdprDataStore` repository and a migration that anonymizes the actor in the append-only audit log instead of deleting rows. The retention policy is documented in the user guide.

- [#226](https://github.com/fabiovincenzi/fairhour/pull/226) [`7f9b552`](https://github.com/fabiovincenzi/fairhour/commit/7f9b5528c602f5039da463257b154d66446716b1) Thanks [@fabiovincenzi](https://github.com/fabiovincenzi)! - Add outgoing webhooks: workspace managers can register HTTPS endpoints for time-entry and invoice events, receive a one-time HMAC signing secret and inspect the delivery log. Deliveries carry a timestamped signature with replay protection, retry with exponential backoff, and refuse private network targets. The delivery secret is encrypted at rest.

- [#225](https://github.com/fabiovincenzi/fairhour/pull/225) [`36d9a9c`](https://github.com/fabiovincenzi/fairhour/commit/36d9a9c6161bdee92da995358c11e6c031aa3b28) Thanks [@fabiovincenzi](https://github.com/fabiovincenzi)! - Add personal access tokens: users create scoped tokens (read, write) with an optional expiry, see the secret once, and revoke them later. Only a SHA-256 hash and a display prefix are stored, authentication records the last-used time, and tokens stay personal to their creator and workspace. The API-token settings page lists and manages the tokens.

- [#238](https://github.com/fabiovincenzi/fairhour/pull/238) [`0ed5509`](https://github.com/fabiovincenzi/fairhour/commit/0ed55094f37ba82a8a9a18acfa4e0ef91df1f763) Thanks [@fabiovincenzi](https://github.com/fabiovincenzi)! - Add the append-only audit log repository and transactional `writeAudit` helper, wired into the
  time entry, rate, budget, expense, tax profile, invoice and catalog repositories so every change
  records its actor, action, entity and a PII-free diff in the same transaction.

- [#194](https://github.com/fabiovincenzi/fairhour/pull/194) [`b3776ed`](https://github.com/fabiovincenzi/fairhour/commit/b3776ed95927dec27fc0bf0a153d5e30db7c96f8) Thanks [@fabiovincenzi](https://github.com/fabiovincenzi)! - Add the workspace-scoped repositories for clients, projects, tasks and tags: validated create and update inputs, listing with search and cursor pagination, archive and restore, hard delete with referenced-row and conflict errors, and a transactional task reorder. Archived rows are hidden from the default listings, and the integration suite proves tenant isolation with the shared kit.

- [#176](https://github.com/fabiovincenzi/fairhour/pull/176) [`ea066da`](https://github.com/fabiovincenzi/fairhour/commit/ea066da87d37a4a0a6151c9e1ddca83a724619fb) Thanks [@fabiovincenzi](https://github.com/fabiovincenzi)! - Add the core domain schema and its first migration: workspaces and memberships, clients, projects,
  tasks, tags, time entries with tag and invoice provenance, rates, budgets, expenses, tax profiles,
  invoices with their immutable computation snapshots, audit log, share links, API tokens, webhooks
  and the Better Auth tables. Tenant tables enforce composite foreign keys and the database enforces
  one running timer per user, immutable issued invoices and an append-only audit log.

- [#237](https://github.com/fabiovincenzi/fairhour/pull/237) [`6a038f3`](https://github.com/fabiovincenzi/fairhour/commit/6a038f3a919752ea81f7efd2919c66b50b9a9c11) Thanks [@fabiovincenzi](https://github.com/fabiovincenzi)! - Add a realistic, deterministic and idempotent demo seed (`pnpm db:seed`) with three workspaces: an Italian forfettario designer, an Italian ordinario developer and a UK freelancer on the generic pack. It includes tax profiles, clients in EUR, CHF, USD, GBP and CAD, fixed-price projects, budgets near their alert thresholds, rates, expenses, tags, draft invoices and six months of seeded time entries.

- [#199](https://github.com/fabiovincenzi/fairhour/pull/199) [`151df97`](https://github.com/fabiovincenzi/fairhour/commit/151df97da4228b6f01f7f16435b56dbc54c12605) Thanks [@fabiovincenzi](https://github.com/fabiovincenzi)! - Add workspace-scoped repositories for rates, budgets, expenses and mileage. Rates support the four
  target scopes and resolve through `resolveRate`; budgets store hours or money with exact thresholds;
  expenses round-trip exact decimals and bigint money and map to invoice `ExtraLine` values. Every
  repository is tenant-isolated and validated with zod at its boundary.

- [#234](https://github.com/fabiovincenzi/fairhour/pull/234) [`d5ae891`](https://github.com/fabiovincenzi/fairhour/commit/d5ae89152ad1ef3cfbecea506a619b6d7538024f) Thanks [@fabiovincenzi](https://github.com/fabiovincenzi)! - Add the workspace-scoped tax-profile and invoice repositories: validated profile configs with a
  single active default, invoice drafts with lines and provenance, gapless per-workspace numbering
  allocated by the counter upsert, issued invoices with an immutable `computationToJson` snapshot
  decoded by `computationFromJson`, and voiding that keeps the number and snapshot. The integration
  suite proves tenant isolation, immutability and consecutive numbers under concurrent issues.

- [#245](https://github.com/fabiovincenzi/fairhour/pull/245) [`e1b1133`](https://github.com/fabiovincenzi/fairhour/commit/e1b11336c83dd6ed6ac522ef87c0fa09bba42aaf) Thanks [@fabiovincenzi](https://github.com/fabiovincenzi)! - Add public demo mode (`DEMO_MODE=true`): outgoing magic-link email is skipped, account deletion, API token, webhook and passkey settings are disabled, and a guarded demo reset wipes every application table before restoring the deterministic demo seed.

- [#212](https://github.com/fabiovincenzi/fairhour/pull/212) [`84a3cbb`](https://github.com/fabiovincenzi/fairhour/commit/84a3cbbee8f1de76f9f9a93f172601326bc739be) Thanks [@fabiovincenzi](https://github.com/fabiovincenzi)! - Add passkeys (WebAuthn) through Better Auth's passkey plugin: users can register, list and remove passkeys in account settings and sign in without email on supported browsers. The database gains a `passkeys` table with its migration.

- [#244](https://github.com/fabiovincenzi/fairhour/pull/244) [`4116cbe`](https://github.com/fabiovincenzi/fairhour/commit/4116cbeff892b80ce45da51802c3b56ce069a3c0) Thanks [@fabiovincenzi](https://github.com/fabiovincenzi)! - Add workspace-scoped report aggregations and the `reports` tRPC router: tracked hours and exact billable amounts per day, ISO week, month, client, project, task, tag and member, grouped in the user's time zone (including DST-safe midnight splits and half/full day-rate projects), effective hourly rate per currency, and budget burn per active project budget. Amounts are summed as `bigint` minor units per currency without implicit conversion, every procedure enforces `reports:read`, and the integration suite covers DST, multi-currency totals and tenant isolation.

- [#254](https://github.com/fabiovincenzi/fairhour/pull/254) [`8e6e3b8`](https://github.com/fabiovincenzi/fairhour/commit/8e6e3b81a3358bbd1e41fd7ed56146e54289e219) Thanks [@fabiovincenzi](https://github.com/fabiovincenzi)! - Add signed, expiring and revocable read-only report share links. Share links store only the SHA-256 hash of an HMAC-signed token, expose a `shareLinks` tRPC router to create, list, revoke and publicly resolve reports, and serve the read-only report at `/share/[token]`. Tampered, expired and revoked links are rejected, access updates `last_accessed_at` only for valid links, and the public view returns only the stored report filters and grouped report data.

- [#233](https://github.com/fabiovincenzi/fairhour/pull/233) [`09f8a7f`](https://github.com/fabiovincenzi/fairhour/commit/09f8a7fcad38fa40f919ef66b9cc160d349427ff) Thanks [@fabiovincenzi](https://github.com/fabiovincenzi)! - Add the workspace-scoped time entries repository: manual entries with tags, atomic start/stop of the single running timer per user (including concurrent starts across transactions), edit, soft delete/restore, split and merge through `@fairhour/core`, overlap queries, range listings, and billable entries for invoice drafts.

- [#215](https://github.com/fabiovincenzi/fairhour/pull/215) [`1acbaf8`](https://github.com/fabiovincenzi/fairhour/commit/1acbaf86555cbc57163d266f1ecfe1c8f98c59b5) Thanks [@Dokaxz](https://github.com/Dokaxz)! - Add Brazilian Portuguese (pt-BR) as an interface language: a full `pt-BR.json` message catalog, the new
  locale in the web i18n config, and `pt-BR` accepted in the user profile locale.

### Patch Changes

- Updated dependencies [[`9ca2ccd`](https://github.com/fabiovincenzi/fairhour/commit/9ca2ccd94945cb4e0a1ac629082b3d0d23a34159), [`3c63aa6`](https://github.com/fabiovincenzi/fairhour/commit/3c63aa60369922c8c8df872e1dbb566e21041eae), [`b3ea6b9`](https://github.com/fabiovincenzi/fairhour/commit/b3ea6b92a6c5624b185cc35429aa5fd3e5ea5034), [`345b337`](https://github.com/fabiovincenzi/fairhour/commit/345b337701a519c2d120d9b346c65a16d0e99e65)]:
  - @fairhour/core@0.2.0
  - @fairhour/tax-core@0.2.0
