# @fairhour/tax-pack-it

## 0.2.0

### Minor Changes

- [#185](https://github.com/fabiovincenzi/fairhour/pull/185) [`616cbf7`](https://github.com/fabiovincenzi/fairhour/commit/616cbf7d72249648ecb0b3e3d5c32309595098a2) Thanks [@fabiovincenzi](https://github.com/fabiovincenzi)! - Add `@fairhour/tax-pack-it/fatturapa`, a pure FatturaPA FPR12 XML generator: it maps an invoice computation plus supplier, customer and transmission data to DatiRitenuta, DatiCassaPrevidenziale, DatiBollo and DatiRiepilogo with the right Natura codes (N2.2 for forfettario), with golden XML fixtures for forfettario and ordinario invoices.

### Patch Changes

- [#169](https://github.com/fabiovincenzi/fairhour/pull/169) [`87b0a3f`](https://github.com/fabiovincenzi/fairhour/commit/87b0a3f6724cf8bad13de24c9e777f3f35b18845) Thanks [@fabiovincenzi](https://github.com/fabiovincenzi)! - Review follow-ups: refuse a zero withholding rate, explain split payment under the flat-rate
  scheme, fix the Italian trace wording, skip pro-rating for an activity starting on 1 January,
  warn when an Italian public administration is not flagged as a withholding agent, use
  CausalePagamento R for commercial agents, and print the art. 15 note on forfettario disbursements.
- Updated dependencies [[`b3ea6b9`](https://github.com/fabiovincenzi/fairhour/commit/b3ea6b92a6c5624b185cc35429aa5fd3e5ea5034), [`345b337`](https://github.com/fabiovincenzi/fairhour/commit/345b337701a519c2d120d9b346c65a16d0e99e65)]:
  - @fairhour/tax-core@0.2.0

## 0.1.1

### Patch Changes

- Updated dependencies [[`5add22c`](https://github.com/fabiovincenzi/fairhour/commit/5add22c920e8c833d9362d7c853fed9328a1dc56)]:
  - @fairhour/tax-core@0.1.1

## 0.1.0

### Minor Changes

- [#1](https://github.com/fabiovincenzi/fairhour/pull/1) [`faf5c05`](https://github.com/fabiovincenzi/fairhour/commit/faf5c05d8e791208875b1b3481a2b4485e66973d) Thanks [@fabiovincenzi](https://github.com/fabiovincenzi)! - First release of the core and the tax engine: exact money arithmetic, DST-safe time math,
  rates, budgets, quick add and invoice drafts; the `TaxPack` engine with explanation traces and a
  conformance suite; the Italian (forfettario and ordinario) and generic VAT packs, and a template
  for new country packs.

### Patch Changes

- Updated dependencies [[`faf5c05`](https://github.com/fabiovincenzi/fairhour/commit/faf5c05d8e791208875b1b3481a2b4485e66973d)]:
  - @fairhour/money@0.1.0
  - @fairhour/tax-core@0.1.0
