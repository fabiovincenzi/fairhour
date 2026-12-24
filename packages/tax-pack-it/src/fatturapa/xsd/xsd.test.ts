/**
 * FPA-003: the FatturaPA XML this pack generates is valid against the official schemas vendored in
 * this folder (README.md: source, validity, checksums). Covers the golden fixtures, the XML of every
 * invoice scenario in fixtures/invoices, and broken documents that the schemas must reject.
 */
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { computeInvoice, parseInvoiceInput } from "@fairhour/tax-core";
import { describe, expect, test } from "vitest";
import { validateXML } from "xmllint-wasm";
import { configSchema } from "../../config";
import { itPack } from "../../index";
import { generateFatturaPaXml } from "../generate";
import forfettarioScenario from "../../../fixtures/fatturapa/forfettario-scenario.json";
import ordinarioScenario from "../../../fixtures/fatturapa/ordinario-scenario.json";

const SIGNATURE_URL = "http://www.w3.org/TR/2002/REC-xmldsig-core-20020212/xmldsig-core-schema.xsd";
const SIGNATURE_FILE = "xmldsig-core-schema.xsd";

/** SHA-256 of the published files, as listed in README.md. */
const CHECKSUMS: Readonly<Record<string, string>> = {
  "Schema_VFPR12_v1.2.3.xsd": "152944f6eef9f5d69ef6e955ee173b32142b00a8c1c5222fc97dfab5910e8a8c",
  "Schema_VFPR12_v1.2.4.xsd": "0b238434b0ad24c4cfc543afd6d1adcabc5978cdeab0b4235b0bc72f748e7b31",
  [SIGNATURE_FILE]: "35cf8197da812c85e40d57891b35c94187569ed474a2dac813ce5090dafcd35c",
};

/** In force since 1 April 2025, and from 11 January 2027. */
const SCHEMAS = ["Schema_VFPR12_v1.2.3.xsd", "Schema_VFPR12_v1.2.4.xsd"] as const;

interface XmlDocument {
  readonly name: string;
  readonly xml: string;
}

function fileUrl(relative: string): URL {
  return new URL(relative, import.meta.url);
}

function readText(relative: string): string {
  return readFileSync(fileURLToPath(fileUrl(relative)), "utf8");
}

/** The official schema, with its signature import pointed at the local copy. */
function schemaText(file: string): string {
  const text = readText(file);
  if (!text.includes(SIGNATURE_URL)) throw new Error(`${file} no longer imports ${SIGNATURE_URL}`);
  return text.replace(SIGNATURE_URL, SIGNATURE_FILE);
}

/** Validation errors, each prefixed with the document's name; empty when all are valid. */
async function validate(file: string, documents: readonly XmlDocument[]): Promise<string[]> {
  const result = await validateXML({
    xml: documents.map(({ name, xml }) => ({ fileName: name, contents: xml })),
    schema: [{ fileName: "fatturapa.xsd", contents: schemaText(file) }],
    preload: [{ fileName: SIGNATURE_FILE, contents: readText(SIGNATURE_FILE) }],
  });
  if (result.valid) return [];
  // A broken schema or document must not pass as "no errors".
  if (result.errors.length === 0) return [result.rawOutput];
  return result.errors.map((error) => `${error.loc?.fileName ?? "?"}: ${error.message}`);
}

const GOLDEN: readonly XmlDocument[] = ["forfettario.xml", "ordinario.xml"].map((name) => ({
  name,
  xml: readText(`../../../fixtures/fatturapa/${name}`),
}));

interface InvoiceFixture {
  readonly config: { readonly regime: string };
  readonly input: unknown;
  readonly expected?: unknown;
}

/** The XML of every invoice scenario that computes (the error scenarios have no document). */
function scenarioDocuments(): XmlDocument[] {
  const dir = fileURLToPath(fileUrl("../../../fixtures/invoices/"));
  return readdirSync(dir)
    .filter((name) => name.endsWith(".json"))
    .sort()
    .flatMap((name) => {
      const fixture = JSON.parse(readFileSync(`${dir}/${name}`, "utf8")) as InvoiceFixture;
      if (fixture.expected === undefined) return [];
      const parties =
        fixture.config.regime === "forfettario" ? forfettarioScenario : ordinarioScenario;
      const computation = computeInvoice(
        itPack,
        configSchema.parse(fixture.config),
        parseInvoiceInput(fixture.input),
      );
      const xml = generateFatturaPaXml({
        computation,
        supplier: parties.supplier,
        customer: parties.customer,
        number: parties.number,
        transmission: parties.transmission,
      });
      return [{ name: name.replace(/\.json$/, ".xml"), xml }];
    });
}

/** Replaces text that must be there, so that a fixture change cannot make a case vacuous. */
function edit(xml: string, from: string, to: string): string {
  if (!xml.includes(from)) throw new Error(`the fixture no longer contains ${from}`);
  return xml.replace(from, to);
}

const ordinario = GOLDEN[1]?.xml ?? "";

const BROKEN = [
  {
    case: "an unknown RegimeFiscale",
    xml: edit(
      ordinario,
      "<RegimeFiscale>RF01</RegimeFiscale>",
      "<RegimeFiscale>RF99</RegimeFiscale>",
    ),
    element: "RegimeFiscale",
  },
  {
    case: "a Quantita without decimals",
    xml: edit(ordinario, "<Quantita>20.00</Quantita>", "<Quantita>20</Quantita>"),
    element: "Quantita",
  },
  {
    case: "Ritenuta NO in DatiCassaPrevidenziale",
    xml: edit(ordinario, "<Ritenuta>SI</Ritenuta>", "<Ritenuta>NO</Ritenuta>"),
    element: "Ritenuta",
  },
  {
    case: "a date in another format",
    xml: edit(ordinario, "<Data>2026-03-15</Data>", "<Data>15/03/2026</Data>"),
    element: "Data",
  },
  {
    case: "a missing Numero",
    xml: edit(ordinario, "<Numero>2/2026</Numero>", ""),
    element: "Numero",
  },
  {
    case: "another namespace",
    xml: edit(ordinario, "/docs/xsd/fatture/v1.2", "/docs/xsd/fatture/v9.9"),
    element: "validation root",
  },
] as const;

describe("official FatturaPA schemas (FPA-003)", () => {
  test.each(Object.entries(CHECKSUMS))("%s is the published file", (file, checksum) => {
    const bytes = readFileSync(fileURLToPath(fileUrl(file)));
    expect(createHash("sha256").update(bytes).digest("hex")).toBe(checksum);
  });

  describe.each(SCHEMAS)("%s", (file) => {
    test("accepts the golden fixtures", async () => {
      expect(await validate(file, GOLDEN)).toEqual([]);
    });

    test("accepts the XML of every invoice scenario", async () => {
      const documents = scenarioDocuments();
      expect(documents.length).toBeGreaterThan(20);
      expect(await validate(file, documents)).toEqual([]);
    });

    test.each(BROKEN)("rejects $case", async ({ case: name, xml, element }) => {
      const errors = await validate(file, [{ name: `${name}.xml`, xml }]);
      expect(errors.join("\n")).toContain(element);
    });
  });
});
