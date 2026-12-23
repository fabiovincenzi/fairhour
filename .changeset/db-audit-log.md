---
"@fairhour/db": minor
---

Add the append-only audit log repository and transactional `writeAudit` helper, wired into the
time entry, rate, budget, expense, tax profile, invoice and catalog repositories so every change
records its actor, action, entity and a PII-free diff in the same transaction.
