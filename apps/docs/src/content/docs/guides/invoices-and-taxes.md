---
title: Invoices and taxes
description: Preview an invoice from billable time, review every amount with its explanation, save an immutable snapshot and export FatturaPA XML.
sidebar:
  order: 4
---

:::danger[Informational figures]
The amounts Fairhour computes are **informational**. Always verify them with your accountant
before you issue an invoice. Fairhour does not provide tax or legal advice.
:::

## Prepare the tax profile first

Before you can preview an invoice, the workspace needs a **tax profile**: choose a tax pack (for
example Italy, or the generic pack for any other country) and fill in its configuration. The form
is generated from the pack's schema, and mistakes are reported inline. Owners manage the tax
profile in workspace settings; see [workspace settings](/fairhour/guides/workspace-settings/).

## From time to invoice

Open **Invoices** and:

1. **Choose a client and a period.** Set the issue date and the start and end of the period.
   Fairhour collects the billable, stopped entries in that period and builds invoice lines grouped
   by project. Running entries are not billed.
2. **Enter exchange rates if needed.** If the client is billed in a currency used by its projects
   or rates, enter the manual exchange rate for each foreign currency, its date and an optional
   source. The preview stays disabled until every needed rate is valid.
3. **Review the computation.** The workspace's tax pack computes every amount and the screen
   shows the summary, the lines and the explanation trace. Quantities and prices are exact
   decimals, and rounding follows the project's setting.
4. **Save.** Saving creates the invoice with the next gapless number and stores an **immutable
   snapshot** of the computation, including the pack version and parameters, so a later change to
   a rate or a rule never alters an invoice you already prepared. Only owners can save invoices.

The preview updates as you change the client, dates or exchange rates. Saving again with
different details creates a new invoice draft with its own number.

## What you get

For every invoice the tax pack returns:

- the subtotal and the **taxable base**,
- contributions, taxes and withholdings, each with its rate and base,
- the VAT summary per tax group,
- **stamp duty** where it applies,
- the **total** and the **net payable** amount,
- the **legal notes** the invoice must carry, and any **warnings**,
- the **explanation trace**.

Totals reconcile exactly: the engine checks that the components add up to the total and fails
loudly when they do not.

## The explanation trace

Each step of the computation appears as a line: what was computed, from which amounts, and which
rule and legal source produced it. Every source shows its citation, a verification badge and the
date it was checked. Trace messages are localizable, starting with English and Italian. The trace
is what lets you (and your accountant) check an amount instead of trusting it.

## An example: Italy

Twenty hours at €50.00, so €1,000.00 of fees, for a freelancer who adds the 4% INPS _rivalsa_:

|                    | Regime forfettario | Regime ordinario |
| ------------------ | ------------------ | ---------------- |
| Fees               | €1,000.00          | €1,000.00        |
| INPS rivalsa (4%)  | €40.00             | €40.00           |
| VAT (22%)          | none               | €228.80          |
| Stamp duty         | €2.00              | not due          |
| **Total**          | **€1,042.00**      | **€1,268.80**    |
| Ritenuta d'acconto | none               | −€208.00         |
| **Net payable**    | **€1,042.00**      | **€1,060.80**    |

The [Italy tax pack](/fairhour/tax-packs/it/#9-worked-examples) documents each rule, its source
and more examples, and the [generic pack](/fairhour/tax-packs/generic/) covers VAT, GST and
sales tax in any other country.

## FatturaPA XML (Italy)

With the Italy tax pack, a saved invoice can be downloaded as **FatturaPA FPR12 XML**:

1. Save the invoice first. The download button is disabled until there is a saved invoice.
2. Fill in the **issuer details** the first time (VAT number, tax code, name, surname for natural
   persons, address, postal code, city, province and country). They are kept in this browser until
   workspace settings store them.
3. Download the file. The name follows the SdI convention, `IT<VAT>_<progressive>.xml`.

The client needs a VAT number or tax code and a complete address (with an Italian province for an
Italian address). The XML uses the regime from the tax profile: `RF19` for forfettario and `RF01`
for ordinario. FatturaPA export is only available with the Italy pack and the forfettario or
ordinario regimes.

## Exports

- A **PDF timesheet** for a client and period, to attach to the invoice, from the
  [reports page](/fairhour/guides/reports/).
- A **CSV export** of the filtered entries, from the same page.
- A **read-only share link** for a report, signed, expiring and revocable, described in
  [reports](/fairhour/guides/reports/#share-a-report).
