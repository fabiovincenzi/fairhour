/**
 * Input of the FatturaPA FPR12 XML generator (docs/tax-packs/it.md, section 13). A computation
 * holds the tax logic; supplier, customer and transmission data come from the caller, because the
 * tax engine never stores personal data.
 */
import type { InvoiceComputation } from "@fairhour/tax-core";

/** FatturaPA `Indirizzo`/`CAP`/`Comune`/`Provincia`/`Nazione`. */
export interface FatturaPaAddress {
  readonly street: string;
  readonly postalCode: string;
  readonly city: string;
  /** Two-letter province, required for Italian addresses by the specification. */
  readonly province?: string;
  /** ISO 3166-1 alpha-2 country code. */
  readonly country: string;
}

/**
 * A `CedentePrestatore` or `CessionarioCommittente`. `surname` absent means a business name
 * (`Denominazione`); present means a natural person (`Nome` + `Cognome`).
 */
export interface FatturaPaParty {
  /** `IdPaese` of the VAT id; defaults to the address country. */
  readonly vatCountry?: string;
  /** `IdCodice` of the VAT id (the Italian partita IVA). */
  readonly vatId?: string;
  /** `CodiceFiscale`, when it differs from the VAT id or the party has no VAT id. */
  readonly taxCode?: string;
  /** `Denominazione`, or `Nome` for a natural person (with `surname`). */
  readonly name: string;
  readonly surname?: string;
  readonly address: FatturaPaAddress;
}

/** The supplier: a party plus the `RegimeFiscale` of the invoice. */
export interface FatturaPaSupplier extends FatturaPaParty {
  /** `RF19` forfettario, `RF01` ordinario (docs/tax-packs/it.md, section 13). */
  readonly regimeFiscale: string;
}

/** `DatiTrasmissione` of the document. */
export interface FatturaPaTransmission {
  /** `ProgressivoInvio`, 1 to 10 alphanumeric characters. */
  readonly progressive: string;
  /** `CodiceDestinatario`; defaults to `0000000` (no code, B2C and foreign clients). */
  readonly recipientCode?: string;
  /** `PECDestinatario`, when the client receives the invoice by certified email. */
  readonly pec?: string;
  /** `IdTrasmittente`; both default to the supplier's VAT id. */
  readonly idCountry?: string;
  readonly idCode?: string;
}

export interface FatturaPaInput {
  readonly computation: InvoiceComputation;
  readonly supplier: FatturaPaSupplier;
  readonly customer: FatturaPaParty;
  /** `Numero` of the document (the progressive number of the invoice). */
  readonly number: string;
  readonly transmission: FatturaPaTransmission;
  /**
   * `Causale` lines; defaults to the computation's legal notes in Italian. Each line is split at
   * 200 characters, the maximum length of a FatturaPA `Causale`.
   */
  readonly causale?: readonly string[];
}
