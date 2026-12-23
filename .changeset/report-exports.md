---
"@fairhour/web": minor
---

Add PDF timesheet and CSV downloads to the reports page. An authenticated `/api/reports/export` route applies the active report filters and the account's time zone, renders the filtered entries with `@fairhour/pdf` or `@fairhour/core` CSV, and returns an attachment named for the report period.
