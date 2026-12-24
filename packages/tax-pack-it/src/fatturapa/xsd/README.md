# Official FatturaPA schemas

Vendored byte for byte for `xsd.test.ts` (FPA-003), which validates the XML of the generator against
them. Nothing in the pack reads these files at run time, and the published package ships only
`dist`.

| File                       | What                                                          | In force from   | SHA-256                                                            |
| -------------------------- | ------------------------------------------------------------- | --------------- | ------------------------------------------------------------------ |
| `Schema_VFPR12_v1.2.3.xsd` | FatturaPA schema 1.2.3, "fattura ordinaria" (FPR12 and FPA12) | 1 April 2025    | `152944f6eef9f5d69ef6e955ee173b32142b00a8c1c5222fc97dfab5910e8a8c` |
| `Schema_VFPR12_v1.2.4.xsd` | FatturaPA schema 1.2.4, "fattura ordinaria" (FPR12 and FPA12) | 11 January 2027 | `0b238434b0ad24c4cfc543afd6d1adcabc5978cdeab0b4235b0bc72f748e7b31` |
| `xmldsig-core-schema.xsd`  | W3C XML Signature schema (Recommendation of 12 February 2002) | —               | `35cf8197da812c85e40d57891b35c94187569ed474a2dac813ce5090dafcd35c` |

Sources, downloaded on 24 December 2026:

- The two FatturaPA schemas from the [FatturaPA documentation page](https://www.fatturapa.gov.it/it/norme-e-regole/documentazione-fattura-elettronica/formato-fatturapa/)
  of the Agenzia delle Entrate:
  [1.2.3](https://www.fatturapa.gov.it/export/documenti/fatturapa/v1.4/Schema_VFPR12_v1.2.3.xsd)
  ("Documentazione valida dal 1 aprile 2025") and
  [1.2.4](https://www.fatturapa.gov.it/export/documenti/fatturapa/v1.5/Schema_VFPR12_v1.2.4.xsd)
  ("Documentazione valida dal 11 gennaio 2027").
- The [signature schema](https://www.w3.org/TR/2002/REC-xmldsig-core-20020212/xmldsig-core-schema.xsd),
  which both FatturaPA schemas import from that URL. It is under the W3C Software License; the
  notice is in its header.

Notes:

- The files keep their CRLF line endings and byte order mark: `.gitattributes` marks them `-text`,
  so the checksums match the published files. The test checks them.
- The test points the signature import at the local copy in memory; the vendored files are never
  edited.
- 1.2.4 differs from 1.2.3 only in its documentation strings, which now cite D.Lgs. 10/2026 instead
  of D.P.R. 633/1972, and in a new `RegimeFiscale` code, `RF21` (forfettario under art. 86 of
  D.Lgs. 117/2017, the third sector). Every type, pattern and other code is the same.
- To add a schema version: download it from the page above, add it here with its checksum and to
  `SCHEMAS` in `xsd.test.ts`, and keep the previous one until it is no longer in force.
