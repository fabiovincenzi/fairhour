# Glossary of Italian tax terms

Italy's invoice rules use a vocabulary of their own. This page explains the Italian terms that
appear in the [Italy tax pack documentation](it.md) for readers who do not work with the Italian
system every day. It is a reading aid, not a rulebook: the pack page gives the exact amounts,
the conditions and the legal source of every rule.

> **Informational only.** These definitions are simplified and are **not tax advice**. Rates,
> thresholds and obligations change; verify an invoice with your accountant (_commercialista_)
> before you issue it.

## The regimes and the business

### _Regime forfettario_ (flat-rate scheme)

The simplified tax regime for small self-employed people and businesses, introduced by Law
190/2014. Its flat-rate name refers to how income tax is calculated: a fixed percentage of
revenue is treated as profit, and a substitute tax is applied to it, so most business expenses
are not deducted. For an invoice, the visible effects are:

- **no VAT** on domestic operations, so the invoice carries a note saying so instead of a VAT
  line;
- **no withholding tax** on the professional's fees, with a note asking the client not to
  withhold;
- an optional INPS _rivalsa_ or professional-fund contribution, and stamp duty on the
  VAT-free amount.

Access is limited by an annual revenue ceiling, and exceeding a higher limit ends the regime
during the year. The pack's [configuration](it.md#4-configuration) and
[revenue tracker](it.md#10-revenue-tracker-forfettario-ceiling) sections cover the details.

### _Regime ordinario_ (standard regime)

The ordinary VAT regime: the invoice charges VAT, applies withholding tax when the client is a
withholding agent, and may include a social-security contribution and stamp duty. The pack also
uses it for the _regime semplificato_, because that regime has the same invoice rules. See
[the pack's scope](it.md#1-scope).

### _Regime semplificato_ (simplified regime)

A bookkeeping simplification for small businesses that keeps the ordinary invoice rules: VAT and
withholding still apply. It is not the same as the _regime forfettario_.

### _Partita IVA_ (VAT number)

The Italian VAT registration number. A self-employed professional or business must have one to
issue invoices. The _partita IVA_ identifies the seller; the client's VAT number is needed for
business-to-business invoices and for cross-border reverse charge.

### _Lavoratore autonomo_ (self-employed worker)

An independent professional or freelancer who works under their own _partita IVA_, as opposed to
an employee (_lavoratore dipendente_). The Italy pack targets these people.

## Tax on the invoice

### _IVA_ (VAT, value added tax)

_Imposta sul valore aggiunto_, the Italian VAT. In the standard regime the invoice shows the
taxable amount, the rate and the VAT, and the client pays the total including VAT. Most
professional services use the 22 % standard rate; reduced rates exist for specific goods and
services. Under _forfettario_ there is no VAT on domestic invoices.

### _Aliquota_, _imponibile_, _imposta_

- _Aliquota_ — the tax **rate**, for example 22 % IVA.
- _Imponibile_ — the **taxable base**, the amount the rate is applied to.
- _Imposta_ — the **tax amount** itself (VAT, stamp duty or another tax).

### _Ritenuta d'acconto_ (withholding tax, advance payment)

A tax the **client** withholds from the professional's fee and pays directly to the State on the
professional's behalf. A client that does this is a _sostituto d'imposta_ (withholding agent):
businesses, other professionals and public administrations normally are; a private individual
usually is not. For professionals' fees the standard rate is 20 %. The invoice shows the
withholding as a deduction from the amount payable, so the professional receives the fee minus
the tax. The _forfettario_ regime is not subject to it. See
[the withholding rule](it.md#7-rules-in-detail).

### _Sostituto d'imposta_ (withholding agent)

The client that is legally required to withhold tax from a payment and remit it to the State,
instead of paying the gross amount to the professional. The pack's wording sometimes calls it
the "withholding agent".

### _Inversione contabile_ (reverse charge)

A VAT mechanism where the **client**, not the seller, accounts for the VAT. For services sold to
a business in another EU country, the Italian invoice carries no VAT and instead states that the
transaction is not subject to Italian VAT and that the client must apply the reverse charge. The
pack uses the FatturaPA _Natura_ code `N2.1` for these lines.

### _Scissione dei pagamenti_ (split payment)

A special rule for certain public-sector clients: the client pays the VAT directly to the State
and the rest of the invoice to the professional. It never applies together with withholding tax.
The invoice shows the split VAT as a deduction from the amount payable.

### _Natura_ (FatturaPA VAT nature code)

The code on an Italian e-invoice that explains **why a line carries no VAT**, for example `N1`
for amounts outside the VAT base, `N2.1` for services outside Italian VAT with reverse charge,
`N2.2` for the _forfettario_ regime, and `N4` for exempt transactions.

### _Nota di credito_ (credit note)

A document that reverses or reduces an earlier invoice. In Italy it is a separate document with
its own number and date, not a negative invoice. The pack computes credit notes with positive
amounts; the document type gives the direction.

## Social security

### _Cassa previdenziale_ (professional pension fund)

A private social-security fund for members of a regulated profession (lawyers, accountants,
engineers, architects and so on), as opposed to the public INPS scheme. Members pay contributions
into their fund, and the fund provides their pension. Each profession has its own _cassa_ with
its own rules and rates.

### _Contributo integrativo_ / _CPA_ (integrative contribution)

A percentage surcharge, added to a professional's fee and charged to the client, that goes to the
professional's _cassa_. The pack calls it the _cassa_ contribution; lawyers' version is commonly
abbreviated _CPA_. It is collected on the fund's behalf, so it is not income for the
professional, but it is generally part of the VAT base. The exact rate depends on the fund.

### _Rivalsa INPS_ (INPS contribution recharge)

An optional 4 % surcharge that professionals enrolled in INPS's _Gestione Separata_ may add to
their fee to recover part of their pension contributions. It is charged to the client, adds to
the invoice total, and is treated as part of the fee for tax purposes (so it enters the VAT and
withholding bases in the standard regime). See
[the INPS rivalsa rule](it.md#7-rules-in-detail).

### _Gestione Separata_ (separate INPS fund)

The INPS pension scheme for people whose work is not covered by another compulsory fund, such as
many freelancers without a professional _cassa_. Contributors may charge clients the _rivalsa
INPS_.

## Stamp duty and electronic invoicing

### _Imposta di bollo_ (stamp duty)

A fixed tax on certain documents, including invoices that are **not subject to VAT**. The current
amount is **€2.00** per invoice, due when the VAT-free amount is **greater than €77.47**; an
invoice at exactly €77.47 does not pay it. For a _forfettario_ invoice the whole document is
VAT-free, so the duty is normally due; for a standard-regime invoice only the VAT-free part
counts. The duty is often recharged to the client as a separate line. See
[the stamp-duty rule](it.md#7-rules-in-detail).

### _Bollo virtuale_ (virtual stamp duty)

The way stamp duty is paid on electronic invoices: no physical stamp is applied. Instead the
invoice is marked as subject to stamp duty, and the amount is paid periodically through the tax
system, under the rules for e-invoices.

### _Fattura elettronica_ (electronic invoice)

An invoice issued, transmitted and stored in a prescribed **XML** format instead of on paper or
as a PDF. In Italy business-to-business and business-to-professional invoices normally follow
this route; the _forfettario_ regime has been included since 2024 (DL 36/2022, art. 18). The XML
format is called **FatturaPA**, and the exchange system is the _Sistema di Interscambio_ (SdI).
The pack computes `exportCodes` that a later FatturaPA generator uses, so the tax logic stays out
of the XML layer. See [the FatturaPA mapping](it.md#13-fatturapa-mapping-phase-10).

### _Sistema di Interscambio_ (_SdI_)

The central system run by the Italian revenue agency (_Agenzia delle Entrate_) that receives,
checks and delivers electronic invoices. An e-invoice is considered issued when the SdI accepts
it.

## Fees, expenses and people

### _Compensi_ (professional fees)

The professional's fees, the core of the invoice and normally the amount on which VAT,
withholding and social-security contributions are calculated.

### _Spese ex art. 15_ (art. 15 disbursements)

Amounts paid **in the client's name and on the client's behalf**, such as court fees or registry
fees, documented separately. They are outside the VAT base and the withholding base: the
professional only advances them. The e-invoice reports them under the `N1` nature code.

### _Spese generali_ (general expenses)

A standard reimbursement of overheads that some professions add to the fee; for lawyers it is a
flat 15 % of the fee. Unlike an art. 15 disbursement, it is part of the fee and enters the VAT
and withholding bases.

### _Commercialista_ (accountant)

An Italian accountant, typically a _dottore commercialista_, who checks tax returns and invoice
compliance. The pack's disclaimer asks users to verify invoices with their _commercialista_.

### _Soglia_ (threshold)

A limit that triggers a rule, for example the €77.47 stamp-duty threshold or the annual revenue
ceiling of the _forfettario_ regime. The pack versions thresholds by the invoice's issue date.

## See also

- [Italy tax pack](it.md): the full rules, worked examples and legal sources.
- [Tax packs overview](/fairhour/tax-packs/): what a tax pack is and how the engine uses it.
