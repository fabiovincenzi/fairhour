---
"@fairhour/db": minor
---

Add the workspace-scoped time-entry repository: manual entries with tags, start/stop with a single running timer per user (serialized under concurrent starts), edits, soft delete and restore, split and merge through `@fairhour/core`, overlap queries, and billable listing for a local-date period in the user's time zone. The integration suite proves tenant isolation and the concurrent-start guarantee against PostgreSQL.
