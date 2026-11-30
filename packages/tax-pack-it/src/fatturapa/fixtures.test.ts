/**
 * Golden XML fixtures (docs/tax-packs/it.md, section 13): one real invoice per scenario, computed
 * with the pack and exported byte for byte. Update a fixture deliberately when the mapping or the
 * pack changes; the diff is the review.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { computeInvoice, parseInvoiceInput } from "@fairhour/tax-core";
import { describe, expect, test } from "vitest";
import { configSchema } from "../config";
import { itPack } from "../index";
import { generateFatturaPaXml } from "./generate";
import forfettarioScenario from "../../fixtures/fatturapa/forfettario-scenario.json";
import ordinarioScenario from "../../fixtures/fatturapa/ordinario-scenario.json";

const SCENARIOS = [
  { name: "forfettario", scenario: forfettarioScenario, golden: "forfettario.xml" },
  { name: "ordinario", scenario: ordinarioScenario, golden: "ordinario.xml" },
] as const;

function golden(name: string): string {
  return readFileSync(fileURLToPath(new URL(`../../fixtures/fatturapa/${name}`, import.meta.url)), {
    encoding: "utf8",
  });
}

describe("FatturaPA golden XML fixtures", () => {
  test.each(SCENARIOS)("$name", ({ scenario, golden: goldenFile }) => {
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
    expect(xml).toBe(golden(goldenFile));
  });
});
