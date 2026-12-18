---
"@fairhour/api": minor
---

Add the rates, budgets and expenses tRPC routers over the DATA-015 workspace repositories. `rates.resolve` reports the level the winning rate was inherited from (task, project, client or workspace) and any exchange conversion, and `budgets.status` reports consumed, remaining, ratio and the crossed thresholds. Money, prices, decimals and seconds travel as exact strings, every procedure enforces the workspace role matrix, and the context now carries the request database.
