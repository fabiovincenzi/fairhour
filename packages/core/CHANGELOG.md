# @fairhour/core

## 0.2.0

### Minor Changes

- [#182](https://github.com/fabiovincenzi/fairhour/pull/182) [`9ca2ccd`](https://github.com/fabiovincenzi/fairhour/commit/9ca2ccd94945cb4e0a1ac629082b3d0d23a34159) Thanks [@fabiovincenzi](https://github.com/fabiovincenzi)! - Add a pure RFC 4180 CSV serializer for time entries that escapes cells spreadsheets would run as formulas (`=`, `+`, `-`, `@`, tab and carriage return) and documents its columns.

### Patch Changes

- [#180](https://github.com/fabiovincenzi/fairhour/pull/180) [`3c63aa6`](https://github.com/fabiovincenzi/fairhour/commit/3c63aa60369922c8c8df872e1dbb566e21041eae) Thanks [@fabiovincenzi](https://github.com/fabiovincenzi)! - Invoice draft review follow-ups: an `invalid-id` draft error names the offending id in its
  `subject`, and a task line with a blank task name is described by its project like one without a
  task name.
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
