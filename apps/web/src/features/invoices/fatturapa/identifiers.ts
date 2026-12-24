/**
 * FatturaPA file naming and transmission identifiers (SdI convention): the file name is
 * `IT<VAT>_<progressive>.xml`, where `<VAT>` is the supplier's Italian VAT number without the
 * country prefix and `<progressive>` is the document's `ProgressivoInvio`.
 */

export interface ParsedVatId {
  /** ISO 3166-1 alpha-2 country code of the VAT id. */
  readonly country: string;
  /** VAT number without the country prefix. */
  readonly code: string;
}

const COUNTRY_PREFIX = /^([A-Z]{2})([A-Z0-9]+)$/;
const VAT_CODE = /^[A-Z0-9]+$/;
const ITALIAN_VAT_CODE = /^\d{11}$/;

function validCode(country: string, code: string): boolean {
  return code.length >= 5 && (country !== "IT" || ITALIAN_VAT_CODE.test(code));
}

/** Split a VAT id into its country prefix and code, using `defaultCountry` when it has none. */
export function parseVatId(vatId: string, defaultCountry = "IT"): ParsedVatId {
  const compact = vatId
    .trim()
    .toUpperCase()
    .replaceAll(/[\s.-]/g, "");
  if (compact === "") throw new RangeError("Expected a VAT id");
  const prefixed = COUNTRY_PREFIX.exec(compact);
  if (prefixed !== null) {
    const country = prefixed[1];
    const code = prefixed[2];
    if (country === undefined || code === undefined || !validCode(country, code)) {
      throw new RangeError("Invalid VAT id");
    }
    return { country, code };
  }
  const country = defaultCountry.toUpperCase();
  if (!VAT_CODE.test(compact) || !validCode(country, compact)) {
    throw new RangeError("Invalid VAT id");
  }
  return { country, code: compact };
}

/** The `ProgressivoInvio` of an invoice sequence, padded to the conventional five digits. */
export function progressiveInvio(sequence: number): string {
  if (!Number.isInteger(sequence) || sequence < 1) {
    throw new RangeError("The invoice sequence must be a positive integer");
  }
  const value = String(sequence);
  if (value.length > 10) throw new RangeError("ProgressivoInvio accepts at most 10 characters");
  return value.padStart(5, "0");
}

/** Validate a `ProgressivoInvio` already in string form. */
export function normalizeProgressive(progressive: string): string {
  const value = progressive.trim();
  if (!/^[A-Za-z0-9]{1,10}$/.test(value)) {
    throw new RangeError("ProgressivoInvio must be 1 to 10 alphanumeric characters");
  }
  return value;
}

/** The Italian VAT code without the `IT` prefix, as required by the SdI file name. */
export function italianVatCode(vatId: string): string {
  const parsed = parseVatId(vatId, "IT");
  if (parsed.country !== "IT") {
    throw new RangeError("The SdI file name needs an Italian VAT id");
  }
  return parsed.code;
}

/** The SdI file name of a FatturaPA document: `IT<VAT>_<progressive>.xml`. */
export function fatturapaFileName(vatId: string, progressive: string): string {
  const code = italianVatCode(vatId);
  const value = normalizeProgressive(progressive);
  return `IT${code}_${value}.xml`;
}
