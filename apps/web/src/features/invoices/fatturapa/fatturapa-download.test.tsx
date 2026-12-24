// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import en from "../../../../messages/en.json";
import { computeInvoice, computationToJson, parseInvoiceInput } from "@fairhour/tax-core";
import { configSchema, itPack } from "@fairhour/tax-pack-it";
import { FatturaPaDownload } from "./fatturapa-download";
import { SUPPLIER_STORAGE_KEY, type SupplierProfile } from "./supplier";

const download = vi.hoisted(() => vi.fn<(xml: string, fileName: string) => void>());

vi.mock("./download", () => ({ downloadXml: download }));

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
          description: "Consulting",
          quantity: "20",
          unit: "hour",
          unitPrice: "50",
        },
      ],
    }),
  ),
);

const client = {
  name: "Acme S.r.l.",
  country: "IT",
  vatId: "IT09876543210",
  taxCode: "09876543210",
  addressLine1: "Via Milano 2",
  postalCode: "20100",
  city: "Milano",
  province: "MI",
};

const profile = { packId: "it", config: { regime: "forfettario" } };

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

const saved = {
  id: "00000000-0000-4000-8000-000000000003",
  number: "1/2026",
  numberSequence: 7,
  computation,
};

function renderDownload(savedInvoice: typeof saved | null = saved): void {
  render(
    <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
      <FatturaPaDownload client={client} profile={profile} saved={savedInvoice} />
    </NextIntlClientProvider>,
  );
}

beforeEach(() => {
  download.mockReset();
  window.localStorage.clear();
  window.localStorage.setItem(SUPPLIER_STORAGE_KEY, JSON.stringify(supplier));
});

afterEach(cleanup);

describe("FatturaPaDownload", () => {
  it("downloads the XML named IT<VAT>_<progressive>.xml", () => {
    renderDownload();
    fireEvent.click(screen.getByRole("button", { name: "Download FatturaPA XML" }));
    expect(download).toHaveBeenCalledTimes(1);
    const [xml, fileName] = download.mock.calls[0] ?? [];
    expect(fileName).toBe("IT01234567890_00007.xml");
    expect(xml).toContain("<RegimeFiscale>RF19</RegimeFiscale>");
    expect(xml).toContain("<Numero>1/2026</Numero>");
  });

  it("asks to save the invoice first", () => {
    renderDownload(null);
    expect(screen.getByRole("button", { name: "Download FatturaPA XML" })).toHaveProperty(
      "disabled",
      true,
    );
    expect(screen.getByText("Save the invoice to download its FatturaPA XML.")).toBeTruthy();
  });

  it("asks for the issuer details when they are missing", () => {
    window.localStorage.clear();
    renderDownload();
    fireEvent.click(screen.getByRole("button", { name: "Download FatturaPA XML" }));
    expect(download).not.toHaveBeenCalled();
    expect(screen.getByRole("alert").textContent).toBe(
      "Complete the issuer details before downloading.",
    );
    expect(screen.getByText("Issuer details (required)")).toBeTruthy();
  });
});
