---
title: Time tracking
description: Track time with the timer, manual entries, quick add, the week calendar, rounding and keyboard shortcuts.
sidebar:
  order: 1
---

## Organize your work

Everything lives in a **workspace**. A workspace holds **clients**, a client holds **projects**,
and a project holds **tasks**. Time is recorded against a project (and optionally a task); you can
also record an entry without a project for internal work. Rates, rounding and budgets are set at
the level where they make sense ([clients and projects](/fairhour/guides/clients-and-projects/),
[rates and budgets](/fairhour/guides/rates-and-budgets/)).

Members of a workspace have one of four roles: **owner**, **admin**, **member** or **viewer**.
Owners manage the billing-relevant settings, admins manage members and projects, members track
time, and viewers read reports ([workspaces and roles](/fairhour/guides/workspaces-and-roles/)).
Changes to time entries and invoice-relevant data are written to an audit log.

## The timer

The timer sits at the top of every signed-in page:

- One running timer per user. Starting a new one stops the running one and starts the new entry.
- Add a description before you start if you like; you can edit the entry later.
- It survives page reloads and stays in sync across browser tabs and devices.
- The page title shows the running time, so you can see it from another tab.
- Stop the timer to turn the running entry into a finished time entry.

## Manual entries

Open **Time entries** and choose **New entry** to add an entry for any start and end. An entry has
a description, a project, an optional task, tags, a **billable** flag and start and end times.

The entries page shows one week at a time, with **List** and **Week calendar** views. In the list
you can edit, **split** and **merge** entries without losing time: splitting at a point and
merging the halves gives back the original entry. Select two or more entries to merge them, change
their project or task, mark them billable or non-billable, or delete them. Split and merge offer an
**Undo** action right after the change.

Fairhour highlights **overlapping** entries so you can fix double bookings. Entries are grouped by
day in your time zone.

In the **Week calendar**, drag on a day column to create an entry, and drag the edges of an entry
to resize it in 15-minute steps. The resize handles also work with the arrow keys: focus one and
press up or down to adjust it by 15 minutes.

## Quick add

Open the command palette and choose **Quick add entry** to type what you did in plain language.
Fairhour shows a preview of the parsed project, duration, date and description before you save:

| You type                                | You get                                               |
| --------------------------------------- | ----------------------------------------------------- |
| `2h design Acme yesterday`              | 2 hours, description "design", client Acme, yesterday |
| `1h30m call with Bob @Website #meeting` | 1 h 30 min, project Website, tag `meeting`            |
| `9:00-10:15 standup`                    | An entry from 09:00 to 10:15                          |

Durations (`2h`, `1.5h`, `90m`, `1h30`), time ranges and dates (today, yesterday, weekdays, ISO
dates) are understood. Clients and projects are matched by name, `@project` and `#tag` pick a
project and a tag, and the rest becomes the description. The keywords exist in English and in
Italian (`oggi`, `ieri`). The preview warns about ambiguous input, an unknown project, a duration
over 24 hours or tags that do not exist yet; those tags are not saved.

## Rounding

Each project can round billable time: **none**, or to **6, 15 or 30 minutes**, in the direction
you choose (up, to the nearest, or down), either on each entry or on the invoice line. Clients can
carry the same defaults so new projects start with your usual rule.

## Time zones

Timestamps are stored in UTC and shown in your time zone. Days, weeks and months in reports are
those of your time zone, correct across daylight saving changes, and entries that cross midnight
are split across the days they cover in reports.

## Keyboard shortcuts

Press <kbd>Ctrl</kbd>+<kbd>K</kbd> (<kbd>⌘</kbd>+<kbd>K</kbd> on macOS) for the command palette.
<kbd>s</kbd> starts or stops the timer, <kbd>n</kbd> opens Quick add for a new entry, and <kbd>?</kbd>
lists every shortcut. Single-key shortcuts are ignored while you type in a field.

## Next

[Clients and projects](/fairhour/guides/clients-and-projects/) explains the structure your entries
belong to, and [rates and budgets](/fairhour/guides/rates-and-budgets/) explains how an entry
becomes an amount.
