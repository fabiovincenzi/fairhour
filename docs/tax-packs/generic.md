# Generic tax pack (`@fairhour/tax-pack-generic`)

> **Disclaimer.** This pack applies the rate, labels and wording **you** configure. It knows no
> country's law: it does not decide whether a sale is taxable, which rate applies, whether a
> reverse charge is allowed or what an invoice must say. The figures are informational; check
> your configuration and your invoices with an accountant or your tax authority's guidance.

- **Pack id:** `generic` · **Countries:** any · **Locales:** `en`, `it` · **Document locale:**
  the user's locale (legal notes are user-supplied text)
- **Status:** implemented (phase 2, TAX-008); see section 8 for the decisions taken while
  implementing it
- **Backlog:** TAX-008 (pack), TAX-010 (docs)
- **Engine contract:** [`docs/design/tax-engine.md`](../design/tax-engine.md)

The generic pack makes Fairhour usable anywhere from day one: a freelancer in the United Kingdom,
Australia, Germany or the United States configures a label ("VAT", "GST", "Sales tax"), a rate
or no tax at all, optional reverse-charge and exemption wording and an optional withholding, and
gets reconciled invoice amounts with an explanation trace. When a country needs real rules
(thresholds, regime-specific wording, contributions), it deserves its own pack.

---

## 1. Configuration

```ts
// packages/tax-pack-generic/src/config.ts (shape; implement with zod 4, JSON in/out)
type Percent = string; // decimal string, 0 ≤ value ≤ 100, at most 4 decimals

type GenericConfig = {
  /** Shown in the summary and the trace: "VAT", "GST", "Sales tax", "IVA", "MwSt". 1..32 chars. */
  taxLabel: string; // default "VAT"
  tax:
    | {
        kind: "rate";
        rate: Percent; // the standard rate, e.g. "20"
        /** Other rates lines may use with treatment { kind: "rate" }; empty = any rate allowed. */
        allowedLineRates: Percent[]; // default [], max 10
      }
    | {
        kind: "none";
        /** Printed on every invoice, e.g. "VAT not applicable, art. 293 B of the CGI". */
        note?: string; // 1..500 chars
      };
  /** Printed when at least one line is exempt and the line gives no reference. */
  exemptNote?: string; // 1..500 chars
  reverseCharge: {
    mode: "off" | "foreign-business-clients"; // default "off"
    /** Required unless mode is "off": the supplier's ISO 3166-1 alpha-2 country. */
    supplierCountry?: string;
    /** Printed on reverse-charge invoices. */
    note: string; // default "Reverse charge", 1..500 chars
  };
  withholding?: {
    label: string; // default "Withholding tax", 1..40 chars
    rate: Percent;
    /** Who must withhold: clients flagged as withholding agents (default), or every business. */
    appliesTo: "withholding-agents" | "business-clients"; // default "withholding-agents"
  };
  rounding: {
    mode: RoundingMode; // default "halfUp"
    /** Tax rounded once per rate on the whole document, or on each line then summed. */
    taxScope: "per-document" | "per-line"; // default "per-document"
  };
  /** Free text printed on every invoice (payment terms belong elsewhere). */
  documentNote?: string; // 1..1000 chars
};
```

Nested objects use `.prefault({})` so their inner defaults apply (zod 4 `.default()` returns the
default value without parsing it). A refinement requires `supplierCountry` when
`reverseCharge.mode !== 'off'`.

| Option               | Default          | Why                                                                                                                                     |
| -------------------- | ---------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `taxLabel`           | `"VAT"`          | The most common name worldwide; any label is accepted.                                                                                  |
| `tax`                | required         | No safe default rate exists; the settings form asks for it.                                                                             |
| `reverseCharge.mode` | `"off"`          | Reverse charge has legal conditions the pack cannot check; the user opts in.                                                            |
| `withholding`        | absent           | Most countries have no withholding on freelance invoices.                                                                               |
| `rounding.mode`      | `"halfUp"`       | The most common commercial rounding; `halfEven` and the others are available.                                                           |
| `rounding.taxScope`  | `"per-document"` | One rounding per rate gives the smallest error; some authorities (for example the UK's HMRC) accept either, so `per-line` is available. |

Per-invoice options (`InvoiceInput.options`): `{ reverseCharge?: 'auto' | 'apply' | 'skip' }`,
default `auto`, to force or suppress the reverse charge on one invoice.

Input checks (`UnsupportedInputError`):

| Issue code                 | Condition                                                                            |
| -------------------------- | ------------------------------------------------------------------------------------ |
| `generic.rate-not-allowed` | a `rate` treatment not equal to `tax.rate` and not in a non-empty `allowedLineRates` |
| `generic.rate-without-tax` | a `rate` treatment while `tax.kind === 'none'`                                       |

Any currency is accepted.

---

## 2. Rule pipeline

| #   | Rule id                  | Applies to               | Output                                                                                  |
| --- | ------------------------ | ------------------------ | --------------------------------------------------------------------------------------- |
| 1   | `generic.classify-lines` | always                   | tax groups and line assignment; reverse-charge, exempt and out-of-scope notes; warnings |
| 2   | `generic.tax`            | `tax.kind === 'rate'`    | `generic.tax` component (kind `tax`, adds to total)                                     |
| 3   | `generic.withholding`    | `withholding` configured | `generic.withholding` (deducted from payable) or an explanation                         |
| 4   | `generic.notes`          | always                   | no-tax note, document note                                                              |

### 2.1 `generic.classify-lines`

| Line treatment       | Condition                      | Group (id, treatment)                                                                                           |
| -------------------- | ------------------------------ | --------------------------------------------------------------------------------------------------------------- |
| `excluded`           |                                | `excluded` (excluded): disbursements outside the taxable amount                                                 |
| `exempt`             |                                | `exempt` (exempt) + note: the line's `reference`, else `exemptNote`, else warning `generic.exempt-without-note` |
| `out-of-scope`       |                                | `out-of-scope` (out-of-scope) + note with the line's `reference` if any                                         |
| `standard` or `rate` | `tax.kind === 'none'`          | `no-tax` (out-of-scope)                                                                                         |
| `standard` or `rate` | reverse charge applies (below) | `reverse-charge` (out-of-scope) + note `reverseCharge.note`                                                     |
| `standard`           | otherwise                      | `tax-<rate>` (taxable, `tax.rate`)                                                                              |
| `rate`               | otherwise                      | `tax-<rate>` (taxable, the line's rate)                                                                         |

Group ids replace the dot of a decimal rate with `-` (`tax-20`, `tax-7-7` for 7.7 %).

The reverse charge applies when the per-invoice option is `apply`, or when it is `auto`, the mode
is `foreign-business-clients`, the client is a `business` and `client.country !==
supplierCountry`. Warning `generic.reverse-charge-without-vat-id` when the client has no `vatId`.
The decision does not check EU membership, VIES registration or the place-of-supply rules: that is
the user's responsibility, stated in the trace. (A list of EU Member States only chooses which
sources the trace cites, section 2.5.)

### 2.2 `generic.tax`

One `tax` component with one allocation per taxable group, computed with `taxAllocations`:
`per-document` rounds `rate × group base` once per group; `per-line` rounds `rate × line net` for
each line and sums per group. Label: the configured `taxLabel` and the rate ("VAT 20%").

### 2.3 `generic.withholding`

Applies when `appliesTo` is `withholding-agents` and `client.isWithholdingAgent`, or when it is
`business-clients` and the client is a `business` or `public-administration`. Base: lines that
are not `excluded` (before tax); amount `rate × base`, rounded with `rounding.mode`; kind
`withholding`, deducted from the amount payable. Otherwise a trace step explains why nothing was
withheld.

### 2.4 `generic.notes`

Adds `tax.note` when there is no tax and `documentNote` when configured, as legal notes with the
key `generic.note.custom` (`"{text}"`).

### 2.5 Sources and parameters

The pack has a single parameter version, `generic-v1`, effective from 1900-01-01, with no legal
values (all values come from the configuration). Every rule and the version cite the source
`generic.user-configuration` (kind `user-configuration`: "Values supplied in the workspace's tax
settings"). The reverse-charge rule additionally cites, as context, Council Directive 2006/112/EC
art. 196 (customer liable for B2B services) and art. 226 point 11a (the invoice mention "Reverse
charge"), marked `verified` against `secondary` sources (see section 8: the official pages could
not be reached while implementing); the pack does not apply EU law, it only prints the user's
wording.

**When the Directive is cited.** Only the trace step and the legal note of an automatic reverse
charge (decision `foreign-business`) carry the two Directive sources, and only when the supplier's
and the client's countries are two different EU Member States on the issue date, from 2013-01-01.
Everything else cites the configuration only: a forced reverse charge (option `apply`, for
example a domestic scheme, which rests on national law), a party outside the EU, and invoices
issued before 2013-01-01. The pack cites the provisions only between parties in different Member
States, the case its automatic reverse charge models. Art. 196 can also make an EU customer liable
for services from a supplier established outside the EU, and point 11a applies wherever the
customer is liable, but the pack cannot check where a party is established or which provision
makes the customer liable. So it does not cite them there: the conservative default is to cite
less rather than cite wrongly. The rule's own `sources` still list all three (everything its steps
may cite).

The Member State list (`src/eu.ts`) serves only this choice:

| Countries (ISO 3166-1)                                                                                 | Member State for the citation | Basis                                                                                                                                                  | Checked                                  |
| ------------------------------------------------------------------------------------------------------ | ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------- |
| AT, BE, BG, CY, CZ, DE, DK, EE, ES, FI, FR, GR, HU, IE, IT, LT, LU, LV, MT, NL, PL, PT, RO, SE, SI, SK | from 2013-01-01               | Treaty on European Union, art. 52(1)                                                                                                                   | to be verified (primary text not read)   |
| HR                                                                                                     | from 2013-07-01               | Treaty of Accession of Croatia (OJ L 112, 24.4.2012)                                                                                                   | to be verified (OJ reference not read)   |
| GB                                                                                                     | 2013-01-01 to 2020-12-31      | Withdrawal Agreement (OJ L 29, 31.1.2020), art. 126 and 127: Union VAT law applied to and in the United Kingdom until the transition period ended      | `secondary` (2020 tax-authority notices) |
| (start of every row)                                                                                   | 2013-01-01                    | Council Directive 2010/45/EU, art. 2: point 11a applies from 2013-01-01 (art. 196 in its current wording applies from 2010-01-01, Directive 2008/8/EC) | `secondary`                              |

Codes are ISO 3166-1 alpha-2, as in the invoice input (`GR` for Greece, not its VAT prefix `EL`).
`isEuMemberState` answers only "was this country a Member State on that day"; the 2013-01-01
citation cutoff lives in `isIntraEuSupply`, which adds it to the membership test. Territories with
their own code (Åland `AX`, Réunion `RE`, ...) are not listed. Two of them are treated as part of a
Member State by the Directive itself: art. 7(2) treats the Principality of Monaco (`MC`) as France
and the Isle of Man (`IM`) as the United Kingdom (an EU Member State until 2020-12-31). Because the
pack compares the codes literally, it does not map `MC` to `FR` or `IM` to `GB`: an invoice to
`MC` or `IM` cites the configuration only, even though for VAT purposes it is a transaction with
France or (until 2020) the United Kingdom. The pack therefore cites less, never wrongly; invoice
those customers as `FR` or `GB` if you want the Directive's context cited. Territories outside the
EU VAT territory that share a Member State's code (Directive art. 6: the Canary Islands, Mount
Athos, Livigno, ...) cannot be told apart by a country code, so an invoice to them still cites the
Directive as context. Council Directive (EU) 2025/516 replaces point 11a from 2030-07-01 and keeps
the mention "Reverse charge" (`secondary`): re-check the citation before that day.

**Northern Ireland.** Enter it with the United Kingdom code `GB`: for services (what this pack
models) Northern Ireland's special status under the Protocol concerns goods, not services (see
[`it.md`](it.md)). The code `XI` that some systems use for Northern Ireland is not an assigned ISO
3166-1 alpha-2 code (it is user-assigned), so the invoice input schema rejects it with
`invalid-country` before any rule runs; send `GB` instead.

---

## 3. Rounding policy

| What        | Mode            | Where                                                              |
| ----------- | --------------- | ------------------------------------------------------------------ |
| Line total  | `rounding.mode` | per line                                                           |
| Tax         | `rounding.mode` | per rate on the document (`per-document`) or per line (`per-line`) |
| Withholding | `rounding.mode` | once on the document                                               |

Totals are sums of rounded amounts, so `total = Σ lines + Σ tax` and `netPayable = total −
withholding` hold exactly.

---

## 4. Examples

All amounts are exact; each example is a golden fixture (section 6).

### 4.1 VAT 20 % (United Kingdom style)

Config: `{ taxLabel: 'VAT', tax: { kind: 'rate', rate: '20' } }`, currency GBP, a UK business
client. 12.5 h × £80.00 = **£1,000.00**; VAT 20 % = **£200.00**; total **£1,200.00**; net
payable £1,200.00.

### 4.2 GST 10 % (Australia style), and the effect of the tax scope

Config: `{ taxLabel: 'GST', tax: { kind: 'rate', rate: '10' } }`, currency AUD. Two lines of
A$10.05.

| `taxScope`     | `mode`     | Computation                         | GST      | Total |
| -------------- | ---------- | ----------------------------------- | -------- | ----- |
| `per-document` | `halfUp`   | 10 % × 20.10 = 2.010                | **2.01** | 22.11 |
| `per-line`     | `halfUp`   | 10 % × 10.05 = 1.005 -> 1.01, twice | **2.02** | 22.12 |
| `per-line`     | `halfEven` | 1.005 -> 1.00, twice                | **2.00** | 22.10 |

A single line of A$1,234.56: GST 123.456 -> **A$123.46**, total **A$1,358.02**.

### 4.3 No tax, with a note

Config: `{ taxLabel: 'VAT', tax: { kind: 'none', note: 'TVA non applicable, art. 293 B du CGI' } }`
(the wording of the French small-business franchise, given here only as an example of
user-supplied text). 15 h × €100.00 = **€1,500.00**; no tax; total and net payable **€1,500.00**;
the note is printed.

### 4.4 Reverse charge

Config: `{ taxLabel: 'VAT', tax: { kind: 'rate', rate: '19' }, reverseCharge: { mode:
'foreign-business-clients', supplierCountry: 'DE', note: 'Reverse charge' } }`.

- Client in France, `business`, `vatId: 'FR12345678901'`: 20 h × €90.00 = **€1,800.00** in group
  `reverse-charge`; no tax; total **€1,800.00**; note "Reverse charge".
- Same invoice to a client in Germany: VAT 19 % = **€342.00**, total **€2,142.00**.
- Client in France without `vatId`: reverse charge still applied (the user configured it), with
  the warning `generic.reverse-charge-without-vat-id`.

### 4.5 Withholding (illustrative)

Config: `{ taxLabel: 'IVA', tax: { kind: 'rate', rate: '21' }, withholding: { label: 'IRPF',
rate: '15', appliesTo: 'business-clients' } }`, a business client. Fees **€1,000.00**; IVA 21 % =
**€210.00**; total **€1,210.00**; withholding 15 % × 1,000.00 = **€150.00**; net payable
**€1,060.00**. This shows the mechanism only: it is not a Spanish tax pack, and the real rules
(rates by year and situation, invoice wording) belong in one.

### 4.6 Disbursement and exempt line

Config as 4.1 with `exemptNote: 'Exempt supply'`. Lines: £500.00 standard, £200.00 `exempt`,
£40.00 `excluded`. VAT 20 % × 500.00 = £100.00; summary `tax-20` 500.00/100.00, `exempt`
200.00/0.00, `excluded` 40.00/0.00; total **£840.00**.

---

## 5. Messages

Keys (both `en` and `it` required): `meta.name` ("Generic" / "Generico"), `meta.description`,
`meta.disclaimer`, `generic.rule.*.title`, `generic.group.tax` ("{label} {rate}"),
`generic.group.exempt`, `generic.group.out-of-scope`, `generic.group.no-tax`,
`generic.group.reverse-charge`, `generic.group.excluded`, `generic.component.tax` ("{label}"),
`generic.component.withholding` ("{label}"), `generic.trace.*`, `generic.formula.*`,
`generic.warning.*`, `generic.issue.*`, `generic.note.custom` ("{text}"),
`generic.rounding.description`. User-supplied labels and notes are passed as `text` parameters,
so they are printed verbatim in every locale.

---

## 6. Test plan and golden fixtures

Table-driven tests for every row of the classification table, every withholding condition, both
tax scopes with every rounding mode on tie values, the per-invoice option, and every warning and
issue code. Property tests specific to the pack: with `tax.kind === 'none'` there is never a `tax`
component; `per-document` tax is within half a minor unit of the exact tax per group;
`per-line` tax is within half a minor unit per line; withholding never exceeds the
non-excluded subtotal. The shared conformance suite runs with valid configs covering every
option.

Fixtures (`packages/tax-pack-generic/fixtures/invoices/`): `vat-20-gbp`, `gst-10-per-document`,
`gst-10-per-line-half-up`, `gst-10-per-line-half-even`, `gst-10-single-line`, `no-tax-with-note`,
`reverse-charge-foreign-business`, `reverse-charge-domestic-client`,
`reverse-charge-missing-vat-id`, `withholding-business-client`, `withholding-private-client`
(none withheld), `exempt-and-excluded-lines`, `jpy-zero-decimals` (¥ amounts, exponent 0),
`kwd-three-decimals` (exponent 3), `error-rate-not-allowed`. Added while implementing (section 8):
`sales-tax-usd-tie-half-up` and `sales-tax-usd-tie-half-even` (8.875 % of $1,212.00 = $107.565,
an exact tie), `reverse-charge-forced`, `reverse-charge-skipped`,
`withholding-agent-with-disbursement`, `exempt-without-note`, `line-references`,
`reduced-rates-per-line`, `no-tax-document-note`, `credit-note`, `zero-lines`,
`error-rate-without-tax`, `error-reverse-charge-without-supplier-country` and
`error-invalid-option`.

---

## 7. Limitations

- Prices are always tax-exclusive; tax-inclusive (gross) pricing is not supported.
- One tax per line: no compound or stacked taxes (Canadian GST + PST/QST, US state + local sales
  tax, Indian CGST + SGST split). A country that needs them needs its own pack (and possibly an
  engine ADR, see the engine design's open points).
- No thresholds, registration limits, stamp duties, social-security contributions or
  regime-specific wording.
- Reverse-charge detection compares countries only; it does not know VIES, the place-of-supply
  rules or exceptions. EU membership (section 2.5) only decides which sources are cited.
- No cash rounding (CHF 0.05 and similar).
- The pack never validates the legal correctness of the user's rates or wording.

---

## 8. Changes during implementation (TAX-008)

Recorded while implementing `packages/tax-pack-generic` (2026-10-10). The configuration, the
pipeline and every example above are unchanged; these are clarifications of points the text left
open, and one correction (the source verification).

- **Classification order and refusals.** A `rate` line under `tax.kind === 'none'` is refused by
  `generic.rate-without-tax` before any rule runs, so in practice only `standard` lines reach the
  `no-tax` row of 2.1. With no tax configured, the per-invoice option `reverseCharge: 'apply'` has
  no effect (there is no tax to reverse). A `rate` line that is not allowed is refused even when
  the reverse charge would apply to it.
- **Reverse charge.** The decision is taken once per invoice and reported in the trace only when
  the invoice has at least one `standard` or `rate` line (otherwise there is nothing to reverse):
  forced by the option, skipped by the option, not a business, domestic client, or foreign business
  client. Nothing is reported when the mode is `off` and the option is `auto`. A
  `public-administration` client is not a `business`, as 2.1 says; use the option `apply` when a
  reverse charge is due to one.
- **Groups.** Taxable groups are listed from the highest rate down, then `reverse-charge`,
  `no-tax`, `exempt`, `out-of-scope` and `excluded`. Rates are normalized, so `"20"` and
  `"20.00"` share `tax-20`. The `no-tax` label is `generic.group.no-tax` ("No {label}"). Groups
  carry no `reference`: the user's text is printed once, as a legal note.
- **Legal notes.** Ids: `generic.note.reverse-charge`; `generic.note.exempt.<n>` and
  `generic.note.out-of-scope.<n>`, one per distinct text in line order (an exempt line's
  `reference`, then `exemptNote` when an exempt line has no reference; duplicates printed once);
  `generic.note.no-tax`; `generic.note.document`. All use `generic.note.custom` ("{text}").
- **Tax.** `taxScope: 'per-document'` is the engine's `per-group` tax scope. The component has a
  `rate` only when the invoice has one rate. The trace has one step per rate (`per-document`,
  formula `core.formula.percentage`), or one step per line and a sum per rate (`per-line`, formula
  `generic.formula.tax-per-line`), so the per-line rounding is visible. No taxable amount: no
  component, and the trace step `generic.trace.tax.none`.
- **Withholding.** The base is the sum of the lines whose treatment is not `excluded`, before tax,
  whatever the tax configuration (reverse charge and no tax included). A zero base gives no
  component and the trace step `generic.trace.withholding.no-base`; a `rate` of `0` gives a
  component of zero. No legal note is added.
- **Facts and parameters.** The rules exchange no facts (`initialFacts` is `{}`); `generic-v1` has
  empty `params`.
- **Messages.** Besides the keys of section 5: `generic.rule.{classify-lines,tax,withholding,
notes}.title`; `generic.trace.classify`, `generic.trace.no-tax`,
  `generic.trace.reverse-charge.{forced,foreign-business,skipped,not-business,domestic}`,
  `generic.trace.tax`, `generic.trace.tax.line`, `generic.trace.tax.per-line`,
  `generic.trace.tax.none`, `generic.trace.withholding` and
  `generic.trace.withholding.{not-agent,individual,no-base}`; `generic.formula.tax-per-line`;
  `generic.warning.{exempt-without-note,reverse-charge-without-vat-id}`;
  `generic.issue.{rate-not-allowed,rate-without-tax}`; `generic.rounding.description-no-tax` and
  `generic.rounding.{mode,scope}.*` (the rounding description names the mode and the scope in
  words). Every user-supplied label and note is a `text` parameter.
- **Sources.** `generic.classify-lines` cites the user configuration and, for its reverse-charge
  part, the two Directive provisions; each trace step and legal note carries only the sources that
  apply to it (the reverse-charge step and note: all three when the reverse charge applies
  automatically between two EU Member States, see 2.5 and the review follow-ups below; everything
  else: the configuration).
  The Directive provisions are marked `verified` on 2026-10-10 against `secondary` sources, not
  `official-summary` as section 2.5 first said: EUR-Lex and the Commission's pages could not be
  reached from the build environment. Art. 226 point 11a was confirmed by a quoted extract ("where
  the customer is liable for the payment of the VAT, the mention 'Reverse charge'") and art. 196
  by professional commentary. **To do before a release:** read both provisions in the consolidated
  text on EUR-Lex and upgrade the verification to `primary-text`. The user-configuration source
  stays `to-be-verified` on purpose.

Review follow-ups (2026-10-11). The configuration, the public exports and the amounts are
unchanged.

- **Directive sources only between Member States.** The trace step and the legal note of every
  reverse charge used to cite art. 196 and art. 226 point 11a, even for a forced (domestic)
  reverse charge or a party outside the EU. They now cite them only for the `foreign-business`
  decision between two EU Member States on the issue date, from 2013-01-01, and the configuration
  otherwise (2.5). The membership list is date-aware (Croatia from 2013-07-01, the United Kingdom
  until 2020-12-31) and lives in `src/eu.ts`, not in the parameters: it computes nothing and only
  chooses citations. The notes of `vatDirectiveArt196` and `vatDirectiveArt226` say when the pack
  cites them. `reverseChargeSources` keeps its three sources.
- **Tax trace under a reverse charge.** With lines in the `reverse-charge` group, the tax rule's
  step is `generic.trace.tax.reverse-charge` ("No {label} charged: the reverse charge applies" /
  "Nessuna imposta ({label}) addebitata: si applica l’inversione contabile") instead of
  `generic.trace.tax.none` ("there is no taxable amount"), which stays for invoices with nothing
  taxable.
- **Italian wording.** `generic.trace.tax`, `generic.trace.tax.line` and
  `generic.trace.tax.per-line` read "{label} (aliquota {rate}) …" instead of "{label} al {rate} …",
  which was ungrammatical for rates read with an initial vowel ("al 8,875%", "al 11%").
- **Verbatim text.** `src/verbatim-text.test.ts` runs every scenario (taxed, per-line, reverse
  charge, forced, no tax) with ICU-like text (`{`, `}`, `'{`, `{x, plural, one {#} other {#}}`,
  apostrophes, `{label}`, `#`) in `taxLabel`, `tax.note`, `exemptNote`, `reverseCharge.note`,
  `documentNote` and `withholding.label`, in `en` and `it`, and checks that group labels, component
  labels, trace steps, legal notes and warnings print it verbatim.
- **Fixtures.** `sales-tax-usd-tie-half-up`, `sales-tax-usd-tie-half-even`, `gst-10-single-line`,
  `jpy-zero-decimals` and `kwd-three-decimals` now also pin `legalNotes: []`, `warnings: []`, the
  line's `groupId` and the trace's rule ids. Their amounts are unchanged.

Review follow-ups (REV-007, 2026-12-01). The configuration, the public exports and the amounts are
unchanged; the only code change is internal (`src/eu.ts`).

- **Monaco and the Isle of Man.** Documented in 2.5: art. 7(2) of the Directive treats `MC` as
  France and `IM` as the United Kingdom (an EU Member State until 2020-12-31), but the pack compares
  the two-letter codes literally and does not list them, so it cites the configuration only for
  those codes. Tests pin `MC` and `IM` as not member states, and not an intra-EU supply, so the
  conservative behavior cannot regress silently.
- **Northern Ireland and `XI`.** Documented in 2.5: enter `GB` (the Protocol's special status
  concerns goods, not the services this pack models); `XI` is a user-assigned code, not an assigned
  ISO 3166-1 code, and `parseInvoiceInput` rejects it with `invalid-country` before any rule runs. A
  test in `src/eu.test.ts` pins both the `GB` path and the rejection.
- **Configuration-only reverse charges and `eu-law`.** A new test in
  `src/rules/classify-lines.test.ts` walks every source of the computation (components, legal notes
  and trace) for a forced reverse charge, a client outside the EU, an invoice before 2013, a
  domestic client and a skipped reverse charge: none carries a source of kind `eu-law`. A companion
  test asserts that an automatic reverse charge between two Member States still cites it, so the
  assertion cannot pass vacuously.
- **`isEuMemberState` and the 2013 cutoff.** The cutoff was moved, not the name: `isEuMemberState`
  now reports membership only (so `DE` is a Member State on 2012-12-31) and `isIntraEuSupply`
  applies `DIRECTIVE_CITED_FROM` before comparing the codes. The computation is unchanged because
  the cutoff was always checked before the citation decision. Tests cover membership before the
  cutoff and the citation cutoff itself.
- **`generic.rate-not-allowed` in the verbatim-text test.** `src/verbatim-text.test.ts` now also
  sends a refused rate through the pack with the same ICU-like `taxLabel` values and both locales,
  and checks that the formatted issue message is the sentinel output with the text substituted (and
  contains the text).
- **Exhaustive membership.** `src/eu.test.ts` enumerates all 249 assigned ISO 3166-1 alpha-2 codes
  through `isCountryCode` and checks that the codes `isEuMemberState` accepts on several boundary
  dates are exactly the expected sets (today's 27; plus `GB` on 2020-12-31; without `HR` on
  2013-06-30; without `GB` from 2021-01-01), so no other country can slip in.
- **Shared EU membership table with `tax-pack-it` (declined, for now).** The two tables answer
  different questions and are not interchangeable: `tax-pack-it` resolves historical membership per
  parameter version for its own rules and citations, while the generic pack only needs the
  date-aware membership that chooses a citation, limited to dates from 2013-01-01. Sharing would
  mean moving an EU list into `@fairhour/tax-core` (another package's public surface) or making one
  MIT pack depend on another, and the lists must be allowed to diverge (the Italian pack includes
  `GB` through 2020 from its own version history). Revisit if a third pack needs the same table, or
  if `tax-core` gains a shared EU VAT territory primitive.
