import type { Component, InvoiceComputation } from "@fairhour/tax-core";
import { describe, expect, test } from "vitest";
import { compute, FORFETTARIO, INPS, IT_PA, line, ORDINARIO } from "../../test/helpers";
import { FatturaPaError, generateFatturaPaXml, type FatturaPaInput } from "./index";

const FORFETTARIO_SUPPLIER: FatturaPaInput["supplier"] = {
  vatId: "01234567890",
  taxCode: "RSSMRA80A01H501U",
  name: "Mario",
  surname: "Rossi",
  address: {
    street: "Via Roma 1",
    postalCode: "00100",
    city: "Roma",
    province: "RM",
    country: "IT",
  },
  regimeFiscale: "RF19",
};

const ORDINARIO_SUPPLIER: FatturaPaInput["supplier"] = {
  vatId: "12345678901",
  taxCode: "12345678901",
  name: "Studio Bianchi",
  address: {
    street: "Via Torino 3",
    postalCode: "10121",
    city: "Torino",
    province: "TO",
    country: "IT",
  },
  regimeFiscale: "RF01",
};

const CUSTOMER: FatturaPaInput["customer"] = {
  vatId: "09876543210",
  taxCode: "09876543210",
  name: "Acme S.r.l.",
  address: {
    street: "Via Milano 2",
    postalCode: "20100",
    city: "Milano",
    province: "MI",
    country: "IT",
  },
};

const TRANSMISSION: FatturaPaInput["transmission"] = {
  progressive: "00001",
  recipientCode: "0000000",
};

function input(
  computation: InvoiceComputation,
  overrides: Partial<Omit<FatturaPaInput, "computation">> = {},
): FatturaPaInput {
  return {
    computation,
    supplier: FORFETTARIO_SUPPLIER,
    customer: CUSTOMER,
    number: "1/2026",
    transmission: TRANSMISSION,
    ...overrides,
  };
}

function codeOf(run: () => unknown): string | undefined {
  try {
    run();
    return undefined;
  } catch (error) {
    return error instanceof FatturaPaError ? error.code : "not-a-fatturapa-error";
  }
}

function withoutRate(component: Component): Component {
  const { rate: _rate, ...rest } = component;
  return rest;
}

function withoutExportCodes(component: Component): Component {
  const { exportCodes: _exportCodes, ...rest } = component;
  return rest;
}

function componentOf(computation: InvoiceComputation, kind: Component["kind"]): Component {
  const found = computation.components.find((component) => component.kind === kind);
  if (found === undefined) throw new Error(`no ${kind} component`);
  return found;
}

describe("generateFatturaPaXml: forfettario", () => {
  const computation = compute({
    ...FORFETTARIO,
    socialSecurity: INPS,
    stampDuty: { charge: "client" },
  });
  const xml = generateFatturaPaXml(input(computation));

  test("writes the FPR12 envelope and the supplier regime", () => {
    expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>\n')).toBe(true);
    expect(xml).toContain(
      '<p:FatturaElettronica versione="FPR12" xmlns:p="http://ivaservizi.agenziaentrate.gov.it/docs/xsd/fatture/v1.2">',
    );
    expect(xml).toContain("<FormatoTrasmissione>FPR12</FormatoTrasmissione>");
    expect(xml).toContain("<RegimeFiscale>RF19</RegimeFiscale>");
    expect(xml).toContain("<TipoDocumento>TD01</TipoDocumento>");
    expect(xml).toContain("<Divisa>EUR</Divisa>");
    expect(xml).toContain("<Data>2026-03-15</Data>");
    expect(xml).toContain("<Numero>1/2026</Numero>");
  });

  test("maps the INPS rivalsa to DatiCassaPrevidenziale TC22", () => {
    expect(xml).toContain("<TipoCassa>TC22</TipoCassa>");
    expect(xml).toContain("<AlCassa>4.00</AlCassa>");
    expect(xml).toContain("<ImportoContributoCassa>40.00</ImportoContributoCassa>");
    expect(xml).toContain("<ImponibileCassa>1000.00</ImponibileCassa>");
    // The rivalsa is not subject to withholding, and the schema has no `NO`: no Ritenuta at all.
    expect(xml).not.toContain("<Ritenuta>");
  });

  test("maps the stamp duty to DatiBollo and the lines to N2.2", () => {
    expect(xml).toContain("<BolloVirtuale>SI</BolloVirtuale>");
    expect(xml).toContain("<ImportoBollo>2.00</ImportoBollo>");
    expect(xml).toContain("<Natura>N2.2</Natura>");
    expect(xml).toContain("<AliquotaIVA>0.00</AliquotaIVA>");
    expect(xml).toContain("<UnitaMisura>ORE</UnitaMisura>");
    expect(xml).toContain("<Quantita>20.00</Quantita>");
    expect(xml).toContain("<PrezzoUnitario>50.00</PrezzoUnitario>");
    expect(xml).toContain("<PrezzoTotale>1000.00</PrezzoTotale>");
    expect(xml).toContain("<ImportoTotaleDocumento>1042.00</ImportoTotaleDocumento>");
  });

  test("the DatiRiepilogo excludes the stamp duty from the non-taxable base", () => {
    expect(xml).toContain("<ImponibileImporto>1040.00</ImponibileImporto>");
    expect(xml).toContain("<Imposta>0.00</Imposta>");
    expect(xml).toContain("regime forfettario ai sensi dell&apos;articolo 1");
    expect(xml).not.toContain("<DatiRitenuta>");
  });
});

describe("generateFatturaPaXml: ordinario", () => {
  const computation = compute({ ...ORDINARIO, socialSecurity: INPS });
  const xml = generateFatturaPaXml(
    input(computation, {
      supplier: ORDINARIO_SUPPLIER,
      number: "2/2026",
      transmission: { progressive: "00002", recipientCode: "M5UXCR1", pec: "beta@pec.it" },
    }),
  );

  test("writes DatiRitenuta from the withholding export codes", () => {
    expect(xml).toContain("<TipoRitenuta>RT01</TipoRitenuta>");
    expect(xml).toContain("<ImportoRitenuta>208.00</ImportoRitenuta>");
    expect(xml).toContain("<AliquotaRitenuta>20.00</AliquotaRitenuta>");
    expect(xml).toContain("<CausalePagamento>A</CausalePagamento>");
  });

  test("writes DatiCassaPrevidenziale with Ritenuta SI and the 22 % DatiRiepilogo", () => {
    expect(xml).toContain("<Ritenuta>SI</Ritenuta>");
    expect(xml).toContain("<AliquotaIVA>22.00</AliquotaIVA>");
    expect(xml).toContain("<ImponibileImporto>1040.00</ImponibileImporto>");
    expect(xml).toContain("<Imposta>228.80</Imposta>");
    expect(xml).toContain("<ImportoTotaleDocumento>1268.80</ImportoTotaleDocumento>");
    expect(xml).not.toContain("<Natura>");
    expect(xml).not.toContain("<DatiBollo>");
    expect(xml).not.toContain("<EsigibilitaIVA>");
  });

  test("writes the recipient code, the PEC and the business regime", () => {
    expect(xml).toContain("<CodiceDestinatario>M5UXCR1</CodiceDestinatario>");
    expect(xml).toContain("<PECDestinatario>beta@pec.it</PECDestinatario>");
    expect(xml).toContain("<RegimeFiscale>RF01</RegimeFiscale>");
  });
});

describe("generateFatturaPaXml: components", () => {
  test("Quantita and PrezzoUnitario carry at least two decimals and keep the significant ones", () => {
    const computation = compute(ORDINARIO, {
      lines: [line("a", "33.3333", { quantity: "1.5", unit: "hour" })],
    });
    const xml = generateFatturaPaXml(input(computation, { supplier: ORDINARIO_SUPPLIER }));
    expect(xml).toContain("<Quantita>1.50</Quantita>");
    expect(xml).toContain("<PrezzoUnitario>33.3333</PrezzoUnitario>");
  });

  test("a credit note is TD04", () => {
    const computation = compute(FORFETTARIO, { documentKind: "credit-note" });
    expect(generateFatturaPaXml(input(computation))).toContain(
      "<TipoDocumento>TD04</TipoDocumento>",
    );
  });

  test("split payment adds EsigibilitaIVA S to the taxable summary rows only", () => {
    const computation = compute(ORDINARIO, {
      client: { ...IT_PA, isWithholdingAgent: false },
    });
    const xml = generateFatturaPaXml(
      input(computation, {
        supplier: ORDINARIO_SUPPLIER,
        customer: { ...CUSTOMER, vatId: "11122233344", taxCode: "11122233344" },
      }),
    );
    expect(xml).toContain("<EsigibilitaIVA>S</EsigibilitaIVA>");
    expect(xml).not.toContain("<DatiRitenuta>");
  });

  test("general expenses become their own DettaglioLinee row", () => {
    const computation = compute({
      ...ORDINARIO,
      socialSecurity: { kind: "cassa", preset: "cassa-forense" },
      generalExpenses: { rate: "15" },
    });
    const xml = generateFatturaPaXml(
      input(computation, {
        supplier: ORDINARIO_SUPPLIER,
        customer: { ...CUSTOMER, vatId: "11122233344", taxCode: "11122233344" },
      }),
    );
    expect(xml.match(/<DettaglioLinee>/g)).toHaveLength(2);
    expect(xml).toContain("<Descrizione>Spese generali 15%</Descrizione>");
    expect(xml).toContain("<NumeroLinea>2</NumeroLinea>");
    expect(xml).toContain("<Quantita>1.00</Quantita>");
    expect(xml).toContain("<TipoCassa>TC01</TipoCassa>");
    expect(xml).toContain("<ImportoContributoCassa>46.00</ImportoContributoCassa>");
    expect(xml).toContain("<Imposta>263.12</Imposta>");
    expect(xml).toContain("<ImportoTotaleDocumento>1459.12</ImportoTotaleDocumento>");
  });

  test("a natural-person customer uses Nome and Cognome", () => {
    const computation = compute(FORFETTARIO);
    const xml = generateFatturaPaXml(
      input(computation, {
        customer: {
          taxCode: "BNCLGU85C15F205X",
          name: "Luigi",
          surname: "Bianchi",
          address: {
            street: "Via Verdi 5",
            postalCode: "00100",
            city: "Roma",
            country: "IT",
          },
        },
      }),
    );
    expect(xml).toContain("<Nome>Luigi</Nome>");
    expect(xml).toContain("<Cognome>Bianchi</Cognome>");
    const customerBlock = xml.slice(
      xml.indexOf("<CessionarioCommittente>"),
      xml.indexOf("</CessionarioCommittente>"),
    );
    expect(customerBlock).not.toContain("<IdFiscaleIVA>");
  });
});

describe("generateFatturaPaXml: XML safety and determinism", () => {
  test("escapes text and attributes", () => {
    const computation = compute(FORFETTARIO, {
      lines: [
        line("l1", "50", {
          description: 'Research & development <phase 1> "quoted"',
        }),
      ],
    });
    const xml = generateFatturaPaXml(
      input(computation, {
        supplier: { ...ORDINARIO_SUPPLIER, name: "Studio d'Arte" },
        customer: { ...CUSTOMER, name: 'A & B <S.r.l.> "test"' },
      }),
    );
    expect(xml).toContain("<Denominazione>Studio d&apos;Arte</Denominazione>");
    expect(xml).toContain(
      "<Denominazione>A &amp; B &lt;S.r.l.&gt; &quot;test&quot;</Denominazione>",
    );
    expect(xml).toContain(
      "<Descrizione>Research &amp; development &lt;phase 1&gt; &quot;quoted&quot;</Descrizione>",
    );
  });

  test("is deterministic", () => {
    const computation = compute({ ...ORDINARIO, socialSecurity: INPS });
    const inputValue = input(computation);
    expect(generateFatturaPaXml(inputValue)).toBe(generateFatturaPaXml(inputValue));
  });

  test("a Causale longer than 200 characters is split into several Causale lines", () => {
    const computation = compute(FORFETTARIO);
    const long = `${"a".repeat(150)} ${"b".repeat(150)}`;
    const xml = generateFatturaPaXml(input(computation, { causale: [long] }));
    const causali = [...xml.matchAll(/<Causale>([^<]*)<\/Causale>/g)].map((match) => match[1]);
    expect(causali.length).toBeGreaterThan(1);
    for (const text of causali) expect((text ?? "").length).toBeLessThanOrEqual(200);
  });

  test("causale overrides the legal notes", () => {
    const computation = compute(FORFETTARIO);
    const xml = generateFatturaPaXml(
      input(computation, { causale: ["Custom wording for the invoice."] }),
    );
    expect(xml).toContain("<Causale>Custom wording for the invoice.</Causale>");
    expect(xml).not.toContain("regime forfettario ai sensi");
  });

  test("empty causale lines are not emitted", () => {
    const xml = generateFatturaPaXml(input(compute(FORFETTARIO), { causale: [""] }));
    expect(xml).not.toContain("<Causale>");
  });

  test("the recipient code and the transmitter id have sensible defaults", () => {
    const computation = compute(FORFETTARIO);
    const defaults = generateFatturaPaXml(
      input(computation, { transmission: { progressive: "00003" } }),
    );
    expect(defaults).toContain("<CodiceDestinatario>0000000</CodiceDestinatario>");
    expect(defaults).not.toContain("<PECDestinatario>");
    expect(defaults).toContain("<IdCodice>01234567890</IdCodice>");

    const overridden = generateFatturaPaXml(
      input(computation, {
        transmission: { progressive: "00004", idCountry: "IT", idCode: "99999999999" },
      }),
    );
    expect(overridden).toContain("<IdCodice>99999999999</IdCodice>");
  });
});

describe("generateFatturaPaXml: invalid data", () => {
  const computation = compute({ ...FORFETTARIO, socialSecurity: INPS });

  test("refuses a currency other than EUR", () => {
    const usd: InvoiceComputation = { ...computation, currency: "USD" };
    expect(codeOf(() => generateFatturaPaXml(input(usd)))).toBe("unsupported-currency");
  });

  test("refuses a line whose tax group is missing from the summary", () => {
    const broken: InvoiceComputation = { ...computation, vatSummary: [] };
    expect(codeOf(() => generateFatturaPaXml(input(broken)))).toBe("missing-group");
  });

  test("refuses a contribution without a rate", () => {
    const contribution = componentOf(computation, "contribution");
    const broken: InvoiceComputation = {
      ...computation,
      components: computation.components.map((component) =>
        component === contribution ? withoutRate(component) : component,
      ),
    };
    expect(codeOf(() => generateFatturaPaXml(input(broken)))).toBe("missing-rate");
  });

  test("refuses a contribution without a FatturaPA code", () => {
    const contribution = componentOf(computation, "contribution");
    const broken: InvoiceComputation = {
      ...computation,
      components: computation.components.map((component) =>
        component === contribution ? withoutExportCodes(component) : component,
      ),
    };
    expect(codeOf(() => generateFatturaPaXml(input(broken)))).toBe("missing-export-code");
  });

  test("refuses a supplier without a VAT id", () => {
    expect(
      codeOf(() =>
        generateFatturaPaXml(
          input(computation, {
            supplier: {
              name: "No VAT",
              address: {
                street: "Via Roma 1",
                postalCode: "00100",
                city: "Roma",
                country: "IT",
              },
              regimeFiscale: "RF19",
            },
          }),
        ),
      ),
    ).toBe("invalid-party");
  });

  test("refuses a customer without a VAT id or a tax code", () => {
    expect(
      codeOf(() =>
        generateFatturaPaXml(
          input(computation, {
            customer: {
              name: "No ids",
              address: {
                street: "Via Milano 2",
                postalCode: "20100",
                city: "Milano",
                country: "IT",
              },
            },
          }),
        ),
      ),
    ).toBe("invalid-party");
  });

  test("refuses an empty progressive", () => {
    expect(
      codeOf(() =>
        generateFatturaPaXml(
          input(computation, { transmission: { progressive: "", recipientCode: "0000000" } }),
        ),
      ),
    ).toBe("invalid-transmission");
  });
});
