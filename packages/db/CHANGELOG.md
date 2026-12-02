# @fairhour/db

## 0.1.0

### Minor Changes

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

### Patch Changes

- Updated dependencies [[`9ca2ccd`](https://github.com/fabiovincenzi/fairhour/commit/9ca2ccd94945cb4e0a1ac629082b3d0d23a34159), [`3c63aa6`](https://github.com/fabiovincenzi/fairhour/commit/3c63aa60369922c8c8df872e1dbb566e21041eae)]:
  - @fairhour/core@0.2.0
