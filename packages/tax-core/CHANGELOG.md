# @fairhour/tax-core

## 0.2.0

### Minor Changes

- [#168](https://github.com/fabiovincenzi/fairhour/pull/168) [`345b337`](https://github.com/fabiovincenzi/fairhour/commit/345b337701a519c2d120d9b346c65a16d0e99e65) Thanks [@fabiovincenzi](https://github.com/fabiovincenzi)! - The conformance suite also runs the summary-row tax check on golden fixtures (`fixtures.golden`)
  and sample inputs (`samples.compute`), so a pack that drops tax while its pinned totals still
  match now fails.

### Patch Changes

- [#166](https://github.com/fabiovincenzi/fairhour/pull/166) [`b3ea6b9`](https://github.com/fabiovincenzi/fairhour/commit/b3ea6b92a6c5624b185cc35429aa5fd3e5ea5034) Thanks [@fabiovincenzi](https://github.com/fabiovincenzi)! - Bound the JSON walk for non-plain objects and sparse arrays, and truncate long path segments in validation error messages.

## 0.1.1

### Patch Changes

- [#151](https://github.com/fabiovincenzi/fairhour/pull/151) [`5add22c`](https://github.com/fabiovincenzi/fairhour/commit/5add22c920e8c833d9362d7c853fed9328a1dc56) Thanks [@fabiovincenzi](https://github.com/fabiovincenzi)! - re-check one tax allocation per group and matching rates in reconciliationFailures (R3)

## 0.1.0

### Minor Changes

- [#1](https://github.com/fabiovincenzi/fairhour/pull/1) [`faf5c05`](https://github.com/fabiovincenzi/fairhour/commit/faf5c05d8e791208875b1b3481a2b4485e66973d) Thanks [@fabiovincenzi](https://github.com/fabiovincenzi)! - First release of the core and the tax engine: exact money arithmetic, DST-safe time math,
  rates, budgets, quick add and invoice drafts; the `TaxPack` engine with explanation traces and a
  conformance suite; the Italian (forfettario and ordinario) and generic VAT packs, and a template
  for new country packs.

### Patch Changes

- Updated dependencies [[`faf5c05`](https://github.com/fabiovincenzi/fairhour/commit/faf5c05d8e791208875b1b3481a2b4485e66973d)]:
  - @fairhour/money@0.1.0
