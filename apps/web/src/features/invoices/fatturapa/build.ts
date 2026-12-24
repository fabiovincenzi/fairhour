import { computationFromJson } from "@fairhour/tax-core";
import {
  generateFatturaPaXml,
  type FatturaPaInput,
  type FatturaPaParty,
  type FatturaPaSupplier,
} from "@fairhour/tax-pack-it/fatturapa";

import {
  fatturapaFileName,
  normalizeProgressive,
  parseVatId,
  type ParsedVatId,
} from "./identifiers";
import type { SupplierProfile } from "./supplier";

/** The customer fields the FatturaPA generator needs, from a client or its snapshot. */
export interface FatturaPaCustomerSource {
  readonly name: string;
  readonly legalName?: string | null | undefined;
  readonly kind?: string | undefined;
  readonly country: string;
  readonly vatId?: string | null | undefined;
  readonly taxCode?: string | null | undefined;
  readonly addressLine1?: string | null | undefined;
  readonly addressLine2?: string | null | undefined;
  readonly postalCode?: string | null | undefined;
  readonly city?: string | null | undefined;
  readonly province?: string | null | undefined;
  readonly pec?: string | null | undefined;
  readonly sdiCode?: string | null | undefined;
}

/** The workspace tax profile fields that determine the FatturaPA `RegimeFiscale`. */
export interface FatturaPaTaxProfileSource {
  readonly packId: string;
  readonly config: Readonly<Record<string, unknown>>;
}

export type FatturaPaDocumentError =
  | "unsupported-pack"
  | "unsupported-regime"
  | "incomplete-supplier"
  | "incomplete-customer"
  | "invalid-computation"
  | "invalid-vat"
  | "invalid-progressive"
  | "generation-failed";

export type FatturaPaDocumentResult =
  | { readonly ok: true; readonly xml: string; readonly fileName: string }
  | { readonly ok: false; readonly error: FatturaPaDocumentError };

export interface BuildFatturaPaDocumentArgs {
  readonly computation: Readonly<Record<string, unknown>> | undefined;
  readonly client: FatturaPaCustomerSource | undefined;
  readonly supplier: SupplierProfile;
  readonly profile: FatturaPaTaxProfileSource | undefined;
  readonly number: string;
  readonly progressive: string;
}

type RegimeFiscale = "RF19" | "RF01";

/** Map the Italian tax profile regime to the FatturaPA `RegimeFiscale` code. */
export function regimeFiscaleOf(profile: FatturaPaTaxProfileSource): RegimeFiscale | undefined {
  if (profile.packId !== "it") return undefined;
  const regime = profile.config.regime;
  if (regime === "forfettario") return "RF19";
  if (regime === "ordinario") return "RF01";
  return undefined;
}

function text(value: string | null | undefined): string {
  return (value ?? "").trim();
}

function optionalText(value: string | null | undefined): string | undefined {
  const trimmed = text(value);
  return trimmed === "" ? undefined : trimmed;
}

function vatOf(vatId: string | null | undefined, country: string): ParsedVatId | undefined {
  const value = optionalText(vatId);
  if (value === undefined) return undefined;
  return parseVatId(value, country);
}

function requiresProvince(country: string): boolean {
  return country === "IT";
}

function supplierParty(
  supplier: SupplierProfile,
  regimeFiscale: RegimeFiscale,
): FatturaPaSupplier | undefined {
  const country = text(supplier.country).toUpperCase();
  const vat = vatOf(supplier.vatId, country);
  const name = text(supplier.name);
  const street = text(supplier.street);
  const postalCode = text(supplier.postalCode);
  const city = text(supplier.city);
  const province = optionalText(supplier.province);
  if (
    vat === undefined ||
    name === "" ||
    street === "" ||
    postalCode === "" ||
    city === "" ||
    !/^[A-Z]{2}$/.test(country) ||
    (requiresProvince(country) && province === undefined)
  ) {
    return undefined;
  }
  const taxCode = optionalText(supplier.taxCode);
  const surname = optionalText(supplier.surname);
  const address = {
    street,
    postalCode,
    city,
    country,
    ...(province === undefined ? {} : { province }),
  };
  return {
    vatCountry: vat.country,
    vatId: vat.code,
    ...(taxCode === undefined ? {} : { taxCode }),
    ...(surname === undefined ? { name } : { name, surname }),
    address,
    regimeFiscale,
  };
}

function customerParty(client: FatturaPaCustomerSource): FatturaPaParty | undefined {
  const country = text(client.country).toUpperCase();
  const name = text(client.legalName) || text(client.name);
  const street = text(client.addressLine1) || text(client.addressLine2);
  const postalCode = text(client.postalCode);
  const city = text(client.city);
  const province = optionalText(client.province);
  const vat = vatOf(client.vatId, country);
  const taxCode = optionalText(client.taxCode);
  if (
    name === "" ||
    street === "" ||
    postalCode === "" ||
    city === "" ||
    !/^[A-Z]{2}$/.test(country) ||
    (requiresProvince(country) && province === undefined) ||
    (vat === undefined && taxCode === undefined)
  ) {
    return undefined;
  }
  const address = {
    street,
    postalCode,
    city,
    country,
    ...(province === undefined ? {} : { province }),
  };
  return {
    ...(vat === undefined ? {} : { vatCountry: vat.country, vatId: vat.code }),
    ...(taxCode === undefined ? {} : { taxCode }),
    name,
    address,
  };
}

/**
 * Build the FatturaPA input and generate the XML for a saved invoice. Every failure is returned
 * as an error code so the screen can show a localized message and open the supplier details.
 */
export function buildFatturaPaDocument(args: BuildFatturaPaDocumentArgs): FatturaPaDocumentResult {
  if (args.profile?.packId !== "it") {
    return { ok: false, error: "unsupported-pack" };
  }
  const regimeFiscale = regimeFiscaleOf(args.profile);
  if (regimeFiscale === undefined) return { ok: false, error: "unsupported-regime" };

  let supplier: FatturaPaSupplier | undefined;
  try {
    supplier = supplierParty(args.supplier, regimeFiscale);
  } catch {
    return { ok: false, error: "invalid-vat" };
  }
  if (supplier === undefined) return { ok: false, error: "incomplete-supplier" };

  if (args.client === undefined) return { ok: false, error: "incomplete-customer" };
  let customer: FatturaPaParty | undefined;
  try {
    customer = customerParty(args.client);
  } catch {
    return { ok: false, error: "incomplete-customer" };
  }
  if (customer === undefined) return { ok: false, error: "incomplete-customer" };

  if (args.computation === undefined) return { ok: false, error: "invalid-computation" };
  let computation;
  try {
    computation = computationFromJson(args.computation);
  } catch {
    return { ok: false, error: "invalid-computation" };
  }

  let progressive: string;
  let fileName: string;
  try {
    progressive = normalizeProgressive(args.progressive);
    fileName = fatturapaFileName(args.supplier.vatId, progressive);
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    return {
      ok: false,
      error: message.includes("ProgressivoInvio") ? "invalid-progressive" : "invalid-vat",
    };
  }

  const recipientCode = optionalText(args.client.sdiCode);
  const pec = optionalText(args.client.pec);
  const input: FatturaPaInput = {
    computation,
    supplier,
    customer,
    number: args.number,
    transmission: {
      progressive,
      ...(recipientCode === undefined ? {} : { recipientCode }),
      ...(pec === undefined ? {} : { pec }),
    },
  };

  try {
    const xml = generateFatturaPaXml(input);
    return { ok: true, xml, fileName };
  } catch {
    return { ok: false, error: "generation-failed" };
  }
}
