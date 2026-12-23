---
"@fairhour/tax-pack-it": patch
---

FatturaPA XML now passes the official schema, which the Sistema di Interscambio checks: `Quantita` and `PrezzoUnitario` carry at least two decimals (`20.00`, not `20`), general-expense lines use `Quantita` `1.00`, and `DatiCassaPrevidenziale` omits `Ritenuta` when the contribution is not subject to withholding (the schema accepts only `SI`). The tests validate the golden fixtures and the XML of every invoice scenario against the official schemas 1.2.3 and 1.2.4, vendored with their source and checksums.
