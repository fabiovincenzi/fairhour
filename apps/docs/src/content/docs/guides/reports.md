---
title: Reports
description: Filter and group tracked time, read the totals and charts, export a PDF timesheet or CSV, and share a read-only report link.
sidebar:
  order: 5
---

The **Reports** page answers where your time and billable amounts went. Every filter is kept in
the page URL, so you can bookmark a report or copy the address to share the same view with a
colleague in the same workspace.

## Filters and grouping

Choose a period (**day**, **week**, **month** or a **custom range**) and narrow it down by
**client**, **project**, **task**, **tags** and **billable status**. Group the rows by:

- time: **day**, **week** or **month**;
- dimension: **client**, **project**, **task**, **tag** or **member**.

The selected period is interpreted in your account's time zone. An entry that crosses midnight is
split across the days it covers, and DST changes do not shift hours into the wrong day. **Reset
filters** returns to the current week grouped by day.

## Totals and table

The summary shows total hours, billable hours and billable amounts, with one amount per currency.
The table lists each group with its exact hours, billable hours and amounts per currency. Hours and
money are computed from exact values, never from the chart coordinates.

## Charts

Below the summary, the report draws four charts:

- **Hours over time** — total and billable hours in the selected period.
- **Revenue by client** — billable amounts per client, in each currency.
- **Effective rate** — billable amount per hour, per currency.
- **Budget burn** — how much of each active project budget was used in the period.

Each chart has a **Chart / Table** switch so the same data is available as a table for screen
readers and keyboard users.

## Export a PDF timesheet or CSV

The **Export** buttons download the current report filters as:

- **Export PDF**: a ready-to-send timesheet with the workspace and client names, the period, the
  entries with start, end, duration and amount, and the exact total.
- **Export CSV**: the filtered entries as RFC 4180 CSV, with headers for the entry id, project and
  task ids, description, billable flag, tags, start and end. Cells that a spreadsheet could read
  as a formula are escaped.

Both downloads use the same filters, time zone and billable rates as the page. The file names
include the date range, for example `timesheet-2026-01-01-2026-01-31.pdf` or
`report-2026-01-01-2026-01-31.csv`. Reading reports and exports needs the `reports:read` permission,
which every role has.

## Share a report

A report can be shared as a **read-only link** with a client. The link stores the report filters,
grouping, expiry and the time zone it was created in; opening `/share/<token>` shows only the
grouped report, never workspace settings or other data.

- Links are **signed** with the instance's `SHARE_LINK_SECRET`. Changing that secret invalidates
  every existing link ([environment reference](/fairhour/self-hosting/environment/)).
- Every link has an **expiry** that must be in the future when it is created.
- A link can be **revoked** at any time; a revoked, expired or invalid link shows an unavailable
  message instead of data.
- Only a hash of the token is stored, so a leaked database does not leak live links.

## Next

[Invoices and taxes](/fairhour/guides/invoices-and-taxes/) turns billable time into an invoice;
[self-hosting](/fairhour/self-hosting/) explains how backups and the share-link secret are managed.
