---
"@fairhour/db": minor
"@fairhour/api": minor
---

Add workspace-scoped report aggregations and the `reports` tRPC router: tracked hours and exact billable amounts per day, ISO week, month, client, project, task, tag and member, grouped in the user's time zone (including DST-safe midnight splits and half/full day-rate projects), effective hourly rate per currency, and budget burn per active project budget. Amounts are summed as `bigint` minor units per currency without implicit conversion, every procedure enforces `reports:read`, and the integration suite covers DST, multi-currency totals and tenant isolation.
