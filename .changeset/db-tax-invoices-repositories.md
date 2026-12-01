---
"@fairhour/db": minor
---

Add the workspace-scoped tax-profile and invoice repositories: validated profile configs with a single active default, invoice drafts with lines and provenance, gapless per-workspace numbering allocated by the counter upsert, issued invoices with an immutable `computationToJson` snapshot decoded by `computationFromJson`, and voiding that keeps the number and snapshot. The integration suite proves tenant isolation, immutability and consecutive numbers under concurrent issues.
