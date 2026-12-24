---
title: Clients, projects and tasks
description: Manage clients, projects and tasks, their billing defaults, rates, currencies and budgets.
sidebar:
  order: 2
---

## Clients

A **client** is who you invoice. Open **Clients** to create, edit, archive, restore or delete one.
Each client carries:

- the name, optional legal name, kind (business, individual or public administration), country and
  contact details;
- the invoicing details: VAT ID, tax code, certified email (PEC), SDI code, withholding agent
  flag, address and payment terms;
- the **currency** used on invoices for this client;
- the default **billing mode** (hourly, fixed price or day rate) and, where it applies, its
  default amount or hours per day;
- optional default **rates**, **rounding** rules and notes.

Archiving hides a client from new work but keeps its history. Deleting a client that is still used
by other records is refused; archive it instead. Archive and delete can be undone from the notice
that appears after the action.

## Projects and tasks

Open **Projects** to see every project grouped by client. A project belongs to one client and
carries its own currency, billing mode, rate, rounding and dates. Open a project to edit it,
manage its **tasks** and its **budget**:

- **Tasks** break a project into smaller pieces. A task can have a description, an estimate in
  hours, its own billable flag and its own rate override.
- A **task** can be archived, restored or deleted independently of the project. Archive and delete
  offer **Undo**.
- When a project is archived it is read-only until you restore it.

Billing modes are:

- **Hourly**: billable hours times the resolved hourly rate.
- **Fixed price**: the agreed amount, whatever the hours. Fairhour still tracks the time and shows
  the effective hourly rate.
- **Day rate**: full and half days times the resolved day rate. You configure how many hours make
  a full day and the threshold from which time counts as a half day.

## Rates

A rate is **per hour** or **per day**. You can set one at four levels, and Fairhour uses the most
specific one:

1. the **task**,
2. the **project**,
3. the **client**,
4. the **workspace default**.

The project and task screens show the resolved rate and where it comes from, for example
"inherited from client: €60/h". Hourly and day rates are separate: a day-rate project never falls
back to an hourly rate. When no rate of the needed kind exists, Fairhour reports that no rate is
configured instead of guessing.

## Currencies

A client has a currency. When projects, tasks or rates use another currency, the invoice screen
asks for an **explicit exchange rate** per currency, with a date and an optional source. Without it
Fairhour refuses to guess and shows an error. Amounts are never converted silently.

## Budgets and alerts

A project can have one budget in **hours** or in **money**, and you choose the alert thresholds as
comma-separated ratios (for example `0.8, 1`). The project page shows the burn as a progress bar
with a text alternative, and a notice appears when new entries cross a threshold. A budget in money
uses the same billing mode, rounding and rates as an invoice; it cannot be measured when no rate is
configured or the currencies do not match.

## Next

[Rates and budgets](/fairhour/guides/rates-and-budgets/) goes deeper into how a rate resolves and
how budgets are measured. [Time tracking](/fairhour/guides/time-tracking/) covers recording time
against these projects.
