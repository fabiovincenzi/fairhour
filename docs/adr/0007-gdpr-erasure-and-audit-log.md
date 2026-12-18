# ADR-0007: GDPR erasure anonymizes the audit-log actor instead of deleting rows

- **Status:** Accepted
- **Date:** 2026-12-18
- **Deciders:** @fabiovincenzi (lead maintainer)
- **Backlog:** DATA-010
- **Supersedes:** none

## Context

DATA-010 adds GDPR data export and account deletion. The right to erasure (GDPR Article 17) is not
absolute: it does not apply when processing is necessary to comply with a legal obligation
(Article 17(3)(b)). In Italy, invoices and accounting records must be kept for ten years
(Article 2220 of the Italian Civil Code, Article 39 of DPR 633/1972), so Fairhour must delete the
person while keeping the invoice records.

Two invariants make that harder than a plain delete:

- **Invoices and their provenance are immutable legal records.** ADR-0006 decided that issued and
  void invoices, their lines, their computation snapshots and the `audit_log` are append-only and
  never deleted; migration 0001 enforces this with database triggers.
- **The `audit_log` stores the acting user.** Every audit row records `actor_user_id`, the person
  who performed the action, plus the actor's name and email (personal data under the GDPR). An
  erased account must not leave that personal data behind.

The account-wide erase therefore needs to anonymize the actor of the user being deleted while
leaving the append-only history and the invoices themselves intact.

## Decision drivers

1. **GDPR compliance.** The erase must remove or anonymize the user's personal data, including
   their identity in the audit log.
2. **Legal integrity.** Issued invoices, their snapshots, their numbering and the audit history
   that explains them must remain complete and reproducible after the erase.
3. **Append-only audit log.** The audit log is a business history written once and never rewritten
   (ADR-0006); an account deletion must not become a backdoor for editing or deleting history.
4. **Operability for self-hosters.** Forward-only SQL migrations, no destructive rewrites that
   cannot be explained, no new external service.

## Considered options

1. **Keep the audit log strictly append-only** and leave `actor_user_id` untouched.
2. **Delete the audit rows** that reference the user being erased.
3. **Relax the append-only trigger to permit exactly the anonymizing update**: set `actor_user_id`
   to `NULL` and leave every other column unchanged (chosen).

### Option 1: keep the actor id untouched

- Good, because the trigger stays exactly as written and history is fully preserved.
- Bad, because the actor's identity remains in the audit log after erasure, which fails the GDPR's
  requirement to remove personal data when there is no overriding obligation. It would also force
  a second, ad-hoc path to scrub audit rows later.

### Option 2: delete the audit rows

- Good, because it removes the personal data entirely and keeps the trigger simple.
- Bad, because it destroys the append-only business history that invoices and their provenance
  depend on, contradicts ADR-0006 and the migration 0001 trigger, and cannot distinguish the rows
  the law requires from the ones it does not.

### Option 3: permit only the anonymizing update

- Good, because the audit history (what happened, when, in which workspace) survives unchanged,
  while the personal identifier is removed; the trigger remains a single, auditable point of
  enforcement.
- Bad, because the audit log is no longer _never_ updated: it admits one narrow, well-defined
  update. The cost is a slightly more complex trigger and a review obligation to keep it narrow.

## Decision

We will anonymize the audit-log actor rather than delete rows. Account deletion sets the erased
user's `audit_log.actor_user_id` to `NULL` (the name/email snapshot on those rows is replaced or
cleared in the same transaction), and migration 0003 rewrites the `audit_log_append_only` trigger
to allow exactly that one update:

- an `UPDATE` is permitted only when `NEW.actor_user_id IS NULL` and every other column equals the
  old row (`to_jsonb(NEW) - ARRAY['actor_user_id']` matches `OLD`); and
- `INSERT` stays unrestricted and `DELETE` stays forbidden, as before.

No other column of an audit row can ever change, and no audit row can ever be deleted. The rest of
the erase (detaching the user from the workspace records they authored, edited, archived or
deleted, and soft-deleting their own time entries) happens in the same transaction; invoices and
their lines are never updated or deleted by it, and drafts are retained like issued invoices.

## Consequences

### Positive

- The erase removes the personal identifier from the audit log while preserving the append-only
  history that backs invoice provenance and reproducibility.
- The trigger remains a single point of enforcement: any attempt to rewrite or delete audit history
  other than the anonymizing update still fails.
- The GDPR obligation is met without deleting the accounting records the law requires.

### Negative

- The audit log is no longer strictly never-updated; it now admits one carefully scoped update,
  which a future migration or repository must not widen.
- The name/email snapshot on audit rows is tied to the pseudonymous id, so the history reads as
  "a deleted user did X" rather than being fully attributed; this is the intended trade-off.

### Revisit when

- A country pack requires erasing (rather than anonymizing) the audit history for a subset of
  records; then reconsider per-record retention and a newer ADR.
- A future requirement needs a second, different kind of audit-log update; do not extend the
  trigger without a new ADR.

## Compliance and enforcement

- Migration 0003 implements the trigger; the `GdprDataStore.erase` integration test
  (`packages/db/test/gdpr.int.test.ts`) proves that the audit actor is anonymized, that invoices
  (issued, void and draft) survive, and that no other audit-log update or delete succeeds.
- `pnpm test:integration` and the CI gates run the test against PostgreSQL.
- Reviewers reject any change that widens the trigger beyond the anonymizing update, and any
  repository that updates or deletes `audit_log` rows.

## Links

- [ADR-0006 Data model and tenancy](0006-data-model-and-tenancy.md)
- [Data retention guide](../../apps/docs/src/content/docs/guides/data-retention.md)
- Migration [`packages/db/migrations/0003_gdpr_audit_anonymization.sql`](../../packages/db/migrations/0003_gdpr_audit_anonymization.sql)
- [`GdprDataStore`](../../packages/db/src/repositories/gdpr.ts)
- GDPR [Article 17](https://eur-lex.europa.eu/eli/reg/2016/679/oj) (right to erasure and its
  limitations)
