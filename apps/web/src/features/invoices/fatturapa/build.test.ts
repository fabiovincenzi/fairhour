// @vitest-environment jsdom

import { computeInvoice, computationToJson, parseInvoiceInput } from "@fairhour/tax-core";
import { configSchema, itPack } from "@fairhour/tax-pack-it";
import { describe, expect, it } from "vitest";

import { buildFatturaPaDocument, regimeFiscaleOf, type FatturaPaCustomerSource } from "./build";
import {
  isSupplierComplete,
  readSupplierProfile,
  writeSupplierProfile,
  type SupplierProfile,
} from "./supplier";

const supplier: SupplierProfile = {
  vatId: "IT01234567890",
  taxCode: "RSSMRA80A01H501U",
  name: "Mario",
  surname: "Rossi",
  street: "Via Roma 1",
  postalCode: "00100",
  city: "Roma",
  province: "RM",
  country: "IT",
};

const client: FatturaPaCustomerSource = {
  name: "Acme S.r.l.",
  country: "IT",
  vatId: "IT09876543210",
  taxCode: "09876543210",
  addressLine1: "Via Milano 2",
  postalCode: "20100",
  city: "Milano",
  province: "MI",
  sdiCode: "ABC1234",
  pec: "acme@pec.example",
};

const computation = computationToJson(
  computeInvoice(
    itPack,
    configSchema.parse({
      regime: "forfettario",
      socialSecurity: { kind: "inps-gestione-separata", rivalsa: true },
      stampDuty: { charge: "client" },
    }),
    parseInvoiceInput({
      issueDate: "2026-03-15",
      currency: "EUR",
      client: {
        country: "IT",
        kind: "business",
        isWithholdingAgent: true,
        vatId: "09876543210",
      },
      lines: [
        {
          id: "l1",
          kind: "service",
          description: "Consulting, 20 hours",
          quantity: "20",
          unit: "hour",
          unitPrice: "50",
        },
      ],
    }),
  ),
);

const profile = { packId: "it", config: { regime: "forfettario" } };

describe("buildFatturaPaDocument", () => {
  it("generates the FatturaPA XML and the SdI file name", () => {
    const result = buildFatturaPaDocument({
      computation,
      client,
      supplier,
      profile,
      number: "1/2026",
      progressive: "00001",
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.fileName).toBe("IT01234567890_00001.xml");
    expect(result.xml).toContain("<RegimeFiscale>RF19</RegimeFiscale>");
    expect(result.xml).toContain("<IdCodice>01234567890</IdCodice>");
    expect(result.xml).toContain("<IdCodice>09876543210</IdCodice>");
    expect(result.xml).toContain("<Numero>1/2026</Numero>");
    expect(result.xml).toContain("<CodiceDestinatario>ABC1234</CodiceDestinatario>");
    expect(result.xml).toContain("<PECDestinatario>acme@pec.example</PECDestinatario>");
    expect(result.xml).toContain("<Natura>N2.2</Natura>");
  });

  it("maps the Italian regimes and refuses unsupported packs", () => {
    expect(regimeFiscaleOf(profile)).toBe("RF19");
    expect(regimeFiscaleOf({ packId: "it", config: { regime: "ordinario" } })).toBe("RF01");
    expect(regimeFiscaleOf({ packId: "generic", config: { regime: "forfettario" } })).toBe(
      undefined,
    );
    const result = buildFatturaPaDocument({
      computation,
      client,
      supplier,
      profile: { packId: "generic", config: {} },
      number: "1/2026",
      progressive: "00001",
    });
    expect(result).toEqual({ ok: false, error: "unsupported-pack" });
  });

  it("reports missing or invalid inputs with codes", () => {
    const base = {
      computation,
      client,
      supplier,
      profile,
      number: "1/2026",
      progressive: "00001",
    };
    expect(buildFatturaPaDocument({ ...base, supplier: { ...supplier, vatId: "" } })).toEqual({
      ok: false,
      error: "incomplete-supplier",
    });
    expect(buildFatturaPaDocument({ ...base, client: { ...client, province: "" } })).toEqual({
      ok: false,
      error: "incomplete-customer",
    });
    expect(
      buildFatturaPaDocument({ ...base, client: { ...client, vatId: "", taxCode: "" } }),
    ).toEqual({ ok: false, error: "incomplete-customer" });
    expect(buildFatturaPaDocument({ ...base, computation: {} })).toEqual({
      ok: false,
      error: "invalid-computation",
    });
    expect(buildFatturaPaDocument({ ...base, progressive: "" })).toEqual({
      ok: false,
      error: "invalid-progressive",
    });
    expect(
      buildFatturaPaDocument({ ...base, supplier: { ...supplier, vatId: "FR12345678901" } }),
    ).toEqual({
      ok: false,
      error: "invalid-vat",
    });
    for (const vatId of ["12", "ABC", "IT-", "ITABCDE"]) {
      expect(buildFatturaPaDocument({ ...base, supplier: { ...supplier, vatId } })).toEqual({
        ok: false,
        error: "invalid-vat",
      });
    }
  });
});

describe("supplier profile", () => {
  it("validates completeness and stores the profile in the browser", () => {
    expect(isSupplierComplete(supplier)).toBe(true);
    expect(isSupplierComplete({ ...supplier, province: "" })).toBe(false);
    expect(isSupplierComplete({ ...supplier, country: "FR", province: "" })).toBe(true);
    expect(isSupplierComplete({ ...supplier, vatId: "" })).toBe(false);
    writeSupplierProfile(supplier);
    expect(readSupplierProfile()).toEqual(supplier);
    window.localStorage.clear();
    expect(readSupplierProfile().vatId).toBe("");
  });
});
