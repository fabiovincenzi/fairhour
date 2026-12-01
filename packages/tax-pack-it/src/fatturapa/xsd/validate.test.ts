/**
 * FatturaPA documents must validate against the official 1.2.3 FPR12 XSD (docs/tax-packs/it.md,
 * section 13). Every golden fixture and every document the generator builds from its scenario is
 * checked; documents that break the schema must be rejected.
 */
import { readdirSync, readFileSync } from "node:fs";
import { computeInvoice, parseInvoiceInput } from "@fairhour/tax-core";
import { describe, expect, test } from "vitest";
import { configSchema } from "../../config";
import { itPack } from "../../index";
import { compute, ORDINARIO } from "../../../test/helpers";
import { generateFatturaPaXml } from "../generate";
import forfettarioScenario from "../../../fixtures/fatturapa/forfettario-scenario.json";
import ordinarioScenario from "../../../fixtures/fatturapa/ordinario-scenario.json";
import { createFatturaPaValidator } from "./validate";

const SCENARIOS = [
  { name: "forfettario", scenario: forfettarioScenario, golden: "forfettario.xml" },
  { name: "ordinario", scenario: ordinarioScenario, golden: "ordinario.xml" },
] as const;

const FIXTURES = new URL("../../../fixtures/fatturapa/", import.meta.url);
const GOLDEN_FILES = readdirSync(FIXTURES)
  .filter((file) => file.endsWith(".xml"))
  .sort();

const validatorPromise = createFatturaPaValidator(
  readFileSync(new URL("./Schema_VFPR12_v1.2.3.xsd", import.meta.url), "utf8"),
  readFileSync(new URL("./xmldsig-core-schema.xsd", import.meta.url), "utf8"),
);

function golden(name: string): string {
  return readFileSync(new URL(name, FIXTURES), { encoding: "utf8" });
}

describe("FatturaPA XSD validation", () => {
  test.each(GOLDEN_FILES)("golden fixture %s is valid", async (file) => {
    const validator = await validatorPromise;
    expect(validator.validate(golden(file))).toBe(true);
  });

  test.each(SCENARIOS)("generated $name document is valid", async ({ scenario, golden: file }) => {
    const validator = await validatorPromise;
    const computation = computeInvoice(
      itPack,
      configSchema.parse(scenario.config),
      parseInvoiceInput(scenario.input),
    );
    const xml = generateFatturaPaXml({
      computation,
      supplier: scenario.supplier,
      customer: scenario.customer,
      number: scenario.number,
      transmission: scenario.transmission,
    });
    expect(validator.validate(xml)).toBe(true);
    expect(xml).toBe(golden(file));
  });

  test("a generated document with general expenses (surcharge) is valid", async () => {
    const validator = await validatorPromise;
    const computation = compute({
      ...ORDINARIO,
      socialSecurity: { kind: "cassa", preset: "cassa-forense" },
      generalExpenses: { rate: "15" },
    });
    const xml = generateFatturaPaXml({
      computation,
      supplier: ordinarioScenario.supplier,
      customer: ordinarioScenario.customer,
      number: ordinarioScenario.number,
      transmission: ordinarioScenario.transmission,
    });
    expect(xml).toContain("<Descrizione>Spese generali 15%</Descrizione>");
    expect(xml).toContain("<Quantita>1.00</Quantita>");
    expect(validator.validate(xml)).toBe(true);
  });

  test("rejects a document with an invalid transmission format", async () => {
    const validator = await validatorPromise;
    const invalid = golden("forfettario.xml").replaceAll("FPR12", "FPR99");
    expect(validator.validate(invalid)).toBe(false);
    expect(() => validator.validateOrThrow(invalid)).toThrow();
  });

  test("rejects a well-formed document that breaks the schema structure", async () => {
    const validator = await validatorPromise;
    const invalid = golden("forfettario.xml").replaceAll(
      "FatturaElettronicaBody",
      "UnexpectedBody",
    );
    expect(validator.validate(invalid)).toBe(false);
    expect(() => validator.validateOrThrow(invalid)).toThrow();
  });
});
