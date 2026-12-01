---
"@fairhour/db": minor
---

Add workspace-scoped repositories for rates, budgets, expenses and mileage. Rates support the four
target scopes and resolve through `resolveRate`; budgets store hours or money with exact thresholds;
expenses round-trip exact decimals and bigint money and map to invoice `ExtraLine` values. Every
repository is tenant-isolated and validated with zod at its boundary.
