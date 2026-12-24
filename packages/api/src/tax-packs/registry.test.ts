import { parseInvoiceInput } from "@fairhour/tax-core";
import { genericPack } from "@fairhour/tax-pack-generic";
import { itPack } from "@fairhour/tax-pack-it";
import { xxPack } from "@fairhour/tax-pack-template";
import { describe, expect, it } from "vitest";
import {
  TEMPLATE_PACK_ID,
  TaxPackRegistry,
  TemplatePackError,
  createInstalledTaxPackRegistry,
} from "./index";

describe("installed tax pack registry", () => {
  const registry = createInstalledTaxPackRegistry();

  it("registers Italy and the generic pack, never the template", () => {
    expect(registry.ids).toEqual(["it", "generic"]);
    expect(registry.get("it")?.meta.id).toBe("it");
    expect(registry.get("generic")?.meta.id).toBe("generic");
    expect(registry.get(TEMPLATE_PACK_ID)).toBeUndefined();
    expect(registry.ids).not.toContain(xxPack.meta.id);
  });

  it("localizes names and descriptions, falling back to English", () => {
    expect(registry.list().map((pack) => pack.name)).toEqual(["Italy", "Generic"]);
    expect(registry.list("It-it").map((pack) => pack.name)).toEqual(["Italia", "Generico"]);
    expect(registry.list("fr").map((pack) => pack.name)).toEqual(["Italy", "Generic"]);
    expect(registry.list("it")[0]?.description).toContain("Professionisti");
  });

  it("returns a JSON Schema the settings form can render", () => {
    const generic = registry.describe("generic");
    expect(generic).toMatchObject({
      id: "generic",
      countries: "any",
      name: "Generic",
      locales: ["en", "it"],
      configJsonSchema: { type: "object" },
    });
    expect(generic?.configJsonSchema.properties).toMatchObject({
      taxLabel: { type: "string" },
    });
    expect(generic?.configJsonSchema.required).toEqual(["tax"]);
    expect(Object.isFrozen(generic?.configJsonSchema)).toBe(true);

    const italy = registry.describe("it", "it");
    expect(italy).toMatchObject({ id: "it", countries: ["IT"], name: "Italia" });
    expect(JSON.stringify(italy?.configJsonSchema)).toContain('"regime"');
  });

  it("exposes the pack's zod configuration schema for server-side validation", () => {
    const entry = registry.get("it");
    expect(entry?.configSchema).toBe(itPack.configSchema);
    expect(
      entry?.configSchema.safeParse({
        regime: "forfettario",
        socialSecurity: { kind: "none" },
      }).success,
    ).toBe(true);
  });

  it("returns undefined for an unknown pack", () => {
    expect(registry.get("de")).toBeUndefined();
    expect(registry.describe("de")).toBeUndefined();
  });

  it("formats the explanation trace of a computation with the pack's rules", () => {
    const entry = registry.get("generic");
    expect(entry).toBeDefined();
    if (entry === undefined) return;
    const computation = entry.handle.compute(
      { taxLabel: "VAT", tax: { kind: "rate", rate: "20" } },
      parseInvoiceInput({
        issueDate: "2026-04-02",
        documentKind: "invoice",
        currency: "EUR",
        client: { country: "IT", kind: "business", isWithholdingAgent: false },
        lines: [
          {
            id: "l1",
            kind: "service",
            description: "Consulting",
            quantity: "1",
            unit: "hour",
            unitPrice: "100",
          },
        ],
      }),
    );
    const trace = entry.trace(computation, "en");
    expect(trace.length).toBeGreaterThan(0);
    expect(trace.every((step) => step.text.length > 0)).toBe(true);
  });
});

describe("TaxPackRegistry registration", () => {
  it("refuses the template pack", () => {
    const registry = new TaxPackRegistry();

    expect(() => registry.register(xxPack)).toThrow(TemplatePackError);
    expect(() => registry.register(xxPack)).toThrow(/template pack "xx" cannot be registered/);
    expect(registry.ids).toEqual([]);
  });

  it("refuses a duplicate id", () => {
    const registry = new TaxPackRegistry().register(itPack);

    expect(() => registry.register(itPack)).toThrow('Tax pack "it" is already registered');
    expect(registry.ids).toEqual(["it"]);
  });

  it("refuses an id that is not a valid pack id", () => {
    const invalid = { ...genericPack, meta: { ...genericPack.meta, id: "Not valid" } };

    expect(() => new TaxPackRegistry().register(invalid)).toThrow(TypeError);
  });
});
