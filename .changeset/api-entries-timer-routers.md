---
"@fairhour/api": minor
---

Add the time entries and running timer tRPC routers over the DATA-014 workspace repository. `entries.list` resolves an inclusive local date range in the user's time zone, DST-safe, and supports the repository filters and cursor pagination; `entries` also exposes get, create, update, delete, split, merge and bulk update. `timer` exposes `current`, `start` (atomically stopping the running timer) and `stop`. Every mutation and the listing return overlap warnings computed with `findOverlaps`, entries are writable only by their owner or a role with `time:manage-others`, and every procedure enforces the workspace role matrix.
