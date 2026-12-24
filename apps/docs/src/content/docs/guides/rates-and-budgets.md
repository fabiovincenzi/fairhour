---
title: Rates and budgets
description: How Fairhour decides what an hour is worth, how fixed prices and day rates work, and how budgets behave.
sidebar:
  order: 3
---

## Which rate applies

A rate is either **per hour** or **per day**. You can set one at four levels, and Fairhour uses
the most specific one:

1. the **task**,
2. the **project**,
3. the **client**,
4. the **workspace default**.

The interface tells you where a rate comes from, for example "inherited from client: €60/h". The
client form can set a default rate for the client; the project page can override it for the
project, and each task can override it again.

### Hourly and day rates are separate

Fairhour resolves the hourly rate and the day rate separately, each through the four levels
above. A level that only has the other kind of rate is skipped:

- An **hourly** project looks for an hourly rate. A day rate is never used for it.
- A **day-rate** project needs a day rate. Fairhour does not fall back to an hourly rate and does
  not multiply it by the hours of a day, because €80 an hour and €560 a day are two different
  numbers that you set on purpose.
- There is no conversion between the two. When no level has a rate of the kind the project needs,
  Fairhour reports a missing rate instead of guessing.

## Billing modes

Each project bills in one of three ways:

- **Hourly.** Billable hours times the resolved hourly rate.
- **Fixed price.** The agreed amount, whatever the hours. Fairhour still tracks the time and
  shows the [effective hourly rate](#effective-hourly-rate) in reports.
- **Day rate.** A full day or a half day, times the resolved day rate. You configure how many
  hours make a full day and the threshold from which time counts as a half day.

## Rounding

Each project can round billable time: **none**, or to **6, 15 or 30 minutes**, in the direction
you choose (up, to the nearest, or down). Choose whether rounding applies to **each entry** or to
the **invoice line** as a whole. Client defaults can prefill the same settings for new projects.

## Currencies

A client has a currency. Mixing currencies on one invoice requires an **explicit exchange rate**,
which is recorded on the invoice draft together with its date and optional source. Without it
Fairhour refuses to guess and reports an error.

## Extra lines

An invoice draft can carry more than time. Expenses (including mileage, kilometers times a rate
per kilometer, and equipment) are kept in the workspace and can be attached to an invoice draft by
the API so the tax pack computes them with the same rules as the time lines.

## Budgets

A project can have a budget in **hours** or in **money**, and a task can carry an estimate.

- Fairhour alerts you when a budget crosses the thresholds you configure, by default **80%** and
  **100%**.
- Project pages show the burn as a progress bar with a text alternative, and a notice appears
  when a new entry crosses a threshold.
- For tasks with an estimate, you can compare estimate and actual.
- A budget in money is measured with the same billing mode, rounding and rate resolution as an
  invoice. When no rate is configured, or the currencies do not match, Fairhour shows that the
  budget cannot be measured instead of inventing an amount.

## Effective hourly rate

Revenue divided by tracked hours, per project and per client: "this fixed-price project paid you
€X per hour". When no time was tracked there is no value, rather than an infinite one. The reports
page charts it and its table view shows the exact values.

## Next

[Invoices and taxes](/fairhour/guides/invoices-and-taxes/) turns these amounts into an invoice.
