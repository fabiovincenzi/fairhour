---
"@fairhour/tax-pack-it": patch
---

Validate generated FatturaPA documents against the official FPR12 1.2.3 XSD. The generator now
writes `Quantita` and `PrezzoUnitario` with two to eight decimals and omits
`DatiCassaPrevidenziale/Ritenuta` when it is not `SI`, as the schema requires.
