/**
 * Errors of the FatturaPA XML generator. Every failure is a programming error in the data the
 * caller supplied: the computation already validated the invoice, so the exporter never guesses.
 */
export type FatturaPaErrorCode =
  | "unsupported-currency"
  | "missing-group"
  | "missing-rate"
  | "missing-export-code"
  | "invalid-party"
  | "invalid-transmission";

export class FatturaPaError extends Error {
  readonly code: FatturaPaErrorCode;

  constructor(code: FatturaPaErrorCode, message: string) {
    super(message);
    this.name = "FatturaPaError";
    this.code = code;
  }
}
