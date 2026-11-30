/**
 * `@fairhour/tax-pack-it/fatturapa`: the FatturaPA FPR12 XML generator (FPA-002,
 * docs/tax-packs/it.md, section 13). Pure: it maps an `InvoiceComputation` plus the supplier,
 * customer and transmission data to a deterministic XML string.
 */
export { FatturaPaError } from "./errors";
export type { FatturaPaErrorCode } from "./errors";
export { generateFatturaPaXml } from "./generate";
export type {
  FatturaPaAddress,
  FatturaPaInput,
  FatturaPaParty,
  FatturaPaSupplier,
  FatturaPaTransmission,
} from "./types";
