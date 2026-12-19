# ADR-0006: Data model and tenancy: UUID ids, workspace-scoped rows and gapless invoice numbering

- **Status:** Accepted
- **Date:** 2026-11-30
- **Deciders:** @fabiovincenzi (lead maintainer)
- **Backlog:** DATA-011, DATA-002, DATA-004, DATA-013 … DATA-016
- **Supersedes:** none

## Context

Phase 3 implements the PostgreSQL data layer, authentication and workspace-scoped repositories. The
contract may only be written once, because DATA-002 (schema), DATA-004 (repository foundation) and
DATA-013 … DATA-016 (per-aggregate repositories) are built in parallel by different agents. The full
table, column, constraint and index catalogue is in
[`docs/design/data-model.md`](../design/data-model.md); this ADR records the decisions that are hard
to reverse and cross package boundaries.

Facts that constrain the design:

- Fairhour is self-hostable with a single PostgreSQL database. A user may belong to several
  workspaces, and a workspace may have owners, admins, members and viewers (DATA-008).
- The product promise is exact money: amounts are legal invoice figures. ADR-0003 fixed
  `@fairhour/money` with `bigint` minor units and exact `Decimal`/`Price`; the database must not
  reintroduce floats or silently rounded decimals.
- Timestamps are UTC instants; local dates belong to the user's IANA zone (ADR-0005).
- Invoices are legal records: once issued they must not change, their computation must remain
  reproducible even after a tax pack or its parameters change, and numbers must not have gaps.
- Better Auth owns user, session, account and verification rows and expects its own text ids; our
  domain tables use physical foreign keys, not an ORM-only convention.
- Cross-tenant access must be impossible, not merely unlikely. A missing `WHERE workspace_id = …`
  must not expose another workspace's rows.
- Migrations are forward-only and reviewed as SQL; self-hosters run them on their own database.
- A timer is per user, not per workspace: the same person must not run two timers in two
  workspaces at the same time.

## Decision drivers

1. **Tenant safety**: a bug in one query must not leak or corrupt another workspace's data.
2. **Exactness**: money, rates and quantities survive every round trip without floats.
3. **Legal integrity**: issued invoices, their snapshots and their numbers are immutable and
   reproducible.
4. **Concurrency correctness**: parallel issues and parallel timer starts cannot corrupt numbering
   or the "one running timer" rule.
5. **Operability for self-hosters**: one database, ordinary SQL, forward-only migrations, no
   proprietary external service.
6. **Parallel delivery**: a contract precise enough that four repositories can be implemented at
   once without colliding.
7. **Portability and tooling fit**: Drizzle ORM, Better Auth, Node 22 and the browser/desktop
   clients must all map the types without lossy conversions.

## Considered options

### Identifiers

1. **Native `uuid` with random v4 values** (chosen).
2. `bigint` identity columns with an opaque public id.
3. UUIDv7 or ULID (time-ordered 128-bit ids).
4. Human-readable text slugs as primary keys.

- **Option 1** is the ordinary PostgreSQL choice, supported by `gen_random_uuid()`, 16 bytes,
  non-enumerable and safe to expose in URLs. It is not time-sortable, so indexes use
  `created_at`/`started_at` for ordering, not the id.
- **Option 2** gives index locality but makes ids guessable and requires a second public id for
  every API resource; it also complicates offline clients that generate ids.
- **Option 3** has better insert locality, but Node 22 has no native UUIDv7 generator; we would own
  and test the generator before there is evidence of an index-locality problem. It can be adopted
  later by changing the default/id generator without changing the column type.
- **Option 4** couples identity to editable names and invites collisions and URL history problems.

### Tenancy

1. **Shared schema with `workspace_id` on every tenant table, composite foreign keys
   `(workspace_id, id)` and a workspace-scoped repository layer** (chosen).
2. Database per tenant.
3. Schema per tenant.
4. Shared schema with PostgreSQL row-level security (RLS) as the primary mechanism.

- **Option 1** keeps one migration path and one connection pool, which is what self-hosting needs.
  The composite foreign keys make cross-workspace references unrepresentable at the database level,
  not only in application code. The repository layer adds the `workspace_id` filter to every query;
  the tenant-isolation test kit proves it.
- **Option 2** gives the strongest isolation but multiplies migrations, backups and connection
  management, and makes cross-workspace membership and reporting awkward.
- **Option 3** is a middle ground but still needs per-schema migration fan-out and is not worth the
  operational cost at Fairhour's scale.
- **Option 4** is valuable defence in depth, but RLS policies are easy to forget, hard to test and
  tied to a database role model that conflicts with a single self-hosted application role. We may
  add RLS later as an extra layer; it cannot replace the composite keys and repository filters.

### Money and decimals

1. **`bigint` minor units plus `char(3)` currency for money, `numeric` read as strings for exact
   decimals and unit prices** (chosen).
2. Floating-point or `numeric` major units for money.
3. A single `money` table or JSON blobs for every amount.
4. Store everything as text and parse in the application.

- **Option 1** matches ADR-0003 exactly: `bigint` cannot hold a fraction of a minor unit, and
  `numeric` preserves rates and unit prices such as €0.4253/km or 22.5 %. Drizzle reads `bigint`
  as `bigint` and `numeric` as `string`, so no lossy JavaScript `number` enters the boundary.
- **Option 2** is either wrong (float) or duplicates currency/rounding knowledge in every query
  (`numeric` money still needs a currency and a minor-unit exponent).
- **Option 3** makes ordinary queries and constraints painful and hides the currency relation.
- **Option 4** loses database-side checks, indexes and arithmetic and invites parse differences.

### Invoice numbering

1. **A row per `(workspace_id, document_kind, year)` in `invoice_number_counters`, incremented with
   `INSERT … ON CONFLICT … DO UPDATE … RETURNING` in the same transaction as the invoice** (chosen).
2. PostgreSQL sequences.
3. `MAX(number) + 1` or `COUNT(*) + 1`.
4. External invoicing service or client-generated numbers.

- **Option 1** is gapless under concurrency: the row lock serializes issues, and a rollback
  releases the number because the counter update is transactional. Numbers are per workspace,
  document kind and year, and voided invoices keep their number.
- **Option 2** is fast but not gapless: a rolled-back transaction consumes a sequence value.
- **Option 3** races unless it locks the whole table, and `COUNT(*)` is wrong after deletions.
- **Option 4** adds an external dependency and does not fit self-hosting; client-generated numbers
  cannot guarantee uniqueness.

### Invoice snapshots

1. **Store the canonical `computationToJson` output plus formatted computations and a hash on the
   invoice row; issued invoices are immutable** (chosen).
2. Recompute the invoice whenever it is displayed.
3. Store only the input and the pack version and recompute on demand.

- **Option 1** is self-contained and survives pack upgrades, parameter changes and profile edits;
  `computationFromJson` is the documented read path. The hash detects accidental corruption.
- **Option 2** violates legal reproducibility: a new pack version can change totals.
- **Option 3** still depends on installed pack versions and cannot render an old catalog wording.

## Decision

We will implement the schema and repositories of
[`docs/design/data-model.md`](../design/data-model.md) with these decisions:

1. **Ids.** Domain tables use `uuid` primary keys (random v4, `gen_random_uuid()` by default, or an
   application-supplied UUID for imports/seeds). Every tenant table also has
   `UNIQUE (workspace_id, id)` as the target of composite foreign keys. Better Auth tables use its
   native `text` ids; `memberships.user_id` and audit actor columns are `text`.
2. **Tenancy.** One schema, `workspace_id` on every tenant table, `ON DELETE CASCADE` to
   `workspaces`, and composite foreign keys `(workspace_id, parent_id)` for every tenant-to-tenant
   reference. Repositories are created with `WorkspaceContext` and never accept a `workspaceId`
   argument; raw table access is not exported. `workspaces` and the auth tables are the only
   user-level exceptions. Cross-tenant reads, updates and deletes are covered by the isolation kit.
3. **Money and decimals.** Money is `bigint` minor units plus a checked `char(3)` ISO 4217 code.
   Unit prices, rates, quantities, ratios and exchange rates are `numeric` read as strings. No
   `real`/`double precision` and no time-zone-less `timestamp` columns exist. All instants are
   `timestamptz`; all calendar dates are `date` (ADR-0005).
4. **Archive vs delete.** Reversible `archived_at` hides dimension rows from default listings while
   keeping references valid; hard delete is restricted to unreferenced rows and drafts. Time entries
   are soft-deleted. Issued/void invoices, their lines, provenance and `audit_log` are immutable and
   never deleted; database triggers enforce this. Audit columns record who created/updated/archived
   a row, and `audit_log` is an append-only business history written in the same transaction.
5. **Auth location.** Better Auth's `users`, `sessions`, `accounts` and `verifications` tables live
   in `packages/db/src/schema/auth.ts`, are global (no `workspace_id`) and are configured with the
   plural model names. Plugin tables (e.g. passkeys) are added in the same file by their feature.
6. **Numbering.** Invoice numbers are per workspace, document kind and year, displayed as
   `INV-YYYY-NNNN` for invoices and `CN-YYYY-NNNN` for credit notes, and allocated by the
   counter-row upsert in the same transaction as the issue. Drafts allocate nothing; voids keep
   their number; credit notes have their own series.
7. **Snapshots.** Issuing stores `computationToJson`, the formatted computations (`en` and document
   locale), a SHA-256 hash and the pack/parameters metadata on the invoice. Issued invoices, lines
   and provenance are immutable via triggers. Reads use `computationFromJson`, never recomputation.
8. **Migrations.** Drizzle-generated SQL, committed and reviewed, applied in order, forward-only and
   immutable once merged. There are no down migrations; fixes are new migrations. CI fails on schema
   drift, and `pnpm db:migrate` is idempotent and takes an advisory lock.

## Consequences

### Positive

- A cross-workspace reference is prevented by the database, not only by code review.
- Money and decimals never pass through a JavaScript float; legal totals are reproducible.
- Invoice numbers are gapless under concurrency without an external service, and voiding does not
  rewrite history.
- Issued invoices and audit history cannot be silently edited by a buggy repository.
- Four repository items can be implemented in parallel against explicit signatures and tables.
- Self-hosters keep one ordinary PostgreSQL database and one forward migration path.

### Negative

- Every tenant table has a redundant `UNIQUE (workspace_id, id)` index and every child needs a
  composite index; storage and write cost are slightly higher.
- UUIDv4 writes are less index-local than UUIDv7 or identity columns; if the volume ever makes this
  measurable, we can change the generator while keeping the `uuid` type.
- The repository layer and the composite keys must both be maintained; a developer bypassing the
  repositories can still read raw tables inside `packages/db` and is caught by review and tests.
- The counter row serializes invoice issues for one workspace/year (acceptable: invoices are issued
  one at a time, not in bulk).
- Forward-only migrations mean an emergency rollback is a new migration, not a down script.
- Better Auth's text ids differ from the domain UUIDs, so joins between memberships and users are
  text and must not be cast.

### Revisit when

- Insert locality of UUIDv4 becomes a measured problem on large workspaces; consider UUIDv7.
- Multiple databases per tenant become a deployment requirement (e.g. regulated enterprise
  hosting) rather than an option; then revisit database-per-tenant.
- Row-level security becomes cheap to test and operate alongside the repository layer; add it as
  defence in depth, not as a replacement.
- A country pack requires a different legal numbering series or format; add a workspace-level
  numbering policy and a new ADR rather than changing issued numbers.

## Compliance and enforcement

- DATA-002 implements the columns, checks, indexes and immutability triggers; `pnpm db:generate`
  produces the committed migration and CI fails on drift (DATA-003).
- DATA-004 implements `WorkspaceContext`, `forWorkspace` and the `describeTenantIsolation` kit;
  every repository test uses it, and every new table/route gets an isolation test (`CLAUDE.md`).
- DATA-013 … DATA-016 implement the repository signatures in the design document and their
  integration tests (money round trips, archive vs delete, concurrency of timers and numbering,
  snapshot round trips).
- `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm test:integration`, `pnpm license:check` and
  `pnpm backlog:validate` are the CI gates. Reviewers check that no `timestamp`, `real` or
  `double precision` money/rate column appears and that new tenant tables have `workspace_id` and
  composite foreign keys.
- The data model is binding for Phase 3 and later phases: changes go through a new migration and,
  when they affect ids, tenancy, money or numbering, through a new ADR that supersedes this one.

## Links

- [Data model design](../design/data-model.md)
- [ADR-0003 Money representation](0003-money-representation.md)
- [ADR-0005 Time zones and dates](0005-time-zones-and-dates.md)
- [Tax engine design](../design/tax-engine.md)
- Backlog DATA-002, DATA-004, DATA-011, DATA-013 … DATA-016, DATA-009
