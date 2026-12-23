import { describe, expect, it } from "vitest";

import {
  createDefaultConfig,
  createDefaultValue,
  discriminatorOf,
  prepareConfig,
  toConfigObject,
  toJsonSchema,
  validateConfig,
} from "./schema";

const genericSchema = toJsonSchema({
  type: "object",
  properties: {
    taxLabel: {
      type: "string",
      default: "VAT",
      minLength: 1,
      maxLength: 32,
      pattern: "\\S",
    },
    tax: {
      oneOf: [
        {
          type: "object",
          properties: {
            kind: { type: "string", const: "rate" },
            rate: {
              type: "string",
              pattern: "^(?:0|[1-9][0-9]?)(?:\\.[0-9]{1,4})?$",
            },
            allowedLineRates: {
              type: "array",
              default: [],
              maxItems: 2,
              items: { type: "string", pattern: "^[0-9]+$" },
            },
          },
          required: ["kind", "rate"],
          additionalProperties: false,
        },
        {
          type: "object",
          properties: {
            kind: { type: "string", const: "none" },
            note: { type: "string", minLength: 1, maxLength: 500 },
          },
          required: ["kind"],
          additionalProperties: false,
        },
      ],
    },
    reverseCharge: {
      type: "object",
      properties: {
        mode: { type: "string", enum: ["off", "foreign-business-clients"], default: "off" },
        note: { type: "string", default: "Reverse charge", minLength: 1 },
      },
      default: {},
      additionalProperties: false,
    },
  },
  required: ["tax"],
  additionalProperties: false,
});

const italySchema = toJsonSchema({
  oneOf: [
    {
      type: "object",
      properties: {
        regime: { type: "string", const: "forfettario" },
        socialSecurity: {
          oneOf: [
            {
              type: "object",
              properties: { kind: { type: "string", const: "none" } },
              required: ["kind"],
              additionalProperties: false,
            },
            {
              type: "object",
              properties: {
                kind: { type: "string", const: "inps-gestione-separata" },
                rivalsa: { type: "boolean", default: true },
                rate: { type: "string", default: "4", pattern: "^[0-9]+$" },
              },
              required: ["kind"],
              additionalProperties: false,
            },
            {
              type: "object",
              properties: {
                kind: { type: "string", const: "cassa" },
                preset: {
                  type: "string",
                  enum: ["cassa-forense", "custom"],
                },
                name: { type: "string", minLength: 1 },
              },
              required: ["kind", "preset"],
              additionalProperties: false,
            },
          ],
        },
        stampDuty: {
          type: "object",
          properties: {
            charge: { type: "string", enum: ["client", "absorbed"], default: "client" },
          },
          default: {},
          additionalProperties: false,
        },
      },
      required: ["regime", "socialSecurity"],
      additionalProperties: false,
    },
    {
      type: "object",
      properties: {
        regime: { type: "string", const: "ordinario" },
        socialSecurity: {
          oneOf: [
            {
              type: "object",
              properties: { kind: { type: "string", const: "none" } },
              required: ["kind"],
              additionalProperties: false,
            },
          ],
        },
      },
      required: ["regime", "socialSecurity"],
      additionalProperties: false,
    },
  ],
});

const genericTax = genericSchema.properties?.tax ?? {};

describe("discriminatorOf", () => {
  it("finds the property that varies across union branches", () => {
    expect(discriminatorOf(genericTax)).toMatchObject({
      property: "kind",
    });
    expect(discriminatorOf(italySchema)?.options.map((option) => option.value)).toEqual([
      "forfettario",
      "ordinario",
    ]);
  });

  it("returns undefined for schemas without a discriminated union", () => {
    expect(discriminatorOf({ type: "string" })).toBeUndefined();
    expect(discriminatorOf({ oneOf: [{ type: "string" }, { type: "number" }] })).toBeUndefined();
  });
});

describe("createDefaultValue", () => {
  it("uses schema defaults, const values and nested defaults", () => {
    expect(createDefaultValue({ type: "string", default: "VAT" })).toBe("VAT");
    expect(createDefaultValue({ type: "string", const: "none" })).toBe("none");
    expect(createDefaultValue({ type: "array", default: [] })).toEqual([]);
    expect(
      createDefaultValue({
        type: "object",
        properties: { mode: { type: "string", default: "off" } },
        default: {},
      }),
    ).toEqual({ mode: "off" });
  });

  it("leaves a required union without a default undefined so the user chooses", () => {
    expect(createDefaultValue(italySchema)).toBeUndefined();
    expect(createDefaultValue(genericTax)).toBeUndefined();
  });

  it("builds a root object from defaults and required values", () => {
    expect(createDefaultConfig(genericSchema)).toEqual({
      taxLabel: "VAT",
      reverseCharge: { mode: "off", note: "Reverse charge" },
    });
  });

  it("builds defaults for the selected branch, including nested discriminator consts", () => {
    const forfettario = discriminatorOf(italySchema)?.options.find(
      (option) => option.value === "forfettario",
    );
    const socialSecurity = forfettario?.schema.properties?.socialSecurity;
    const inpsBranch = discriminatorOf(socialSecurity ?? {})?.options.find(
      (option) => option.value === "inps-gestione-separata",
    );
    expect(inpsBranch === undefined ? undefined : createDefaultValue(inpsBranch.schema)).toEqual({
      kind: "inps-gestione-separata",
      rivalsa: true,
      rate: "4",
    });
  });
});

describe("validateConfig", () => {
  it("accepts a valid configuration and fills nothing itself", () => {
    expect(
      validateConfig(genericSchema, {
        taxLabel: "VAT",
        tax: { kind: "rate", rate: "20", allowedLineRates: ["10", "4"] },
        reverseCharge: { mode: "off", note: "Reverse charge" },
      }),
    ).toEqual([]);
  });

  it("reports missing required fields and the union discriminator inline", () => {
    expect(validateConfig(genericSchema, {})).toEqual([{ path: ["tax"], code: "required" }]);
    expect(validateConfig(genericSchema, { tax: {} })).toEqual([
      { path: ["tax", "kind"], code: "required" },
    ]);
    expect(validateConfig(italySchema, {})).toEqual([{ path: ["regime"], code: "required" }]);
  });

  it("reports string constraints, patterns and array item errors by path", () => {
    const issues = validateConfig(genericSchema, {
      taxLabel: " ",
      tax: { kind: "rate", rate: "abc", allowedLineRates: ["10", "bad", "3"] },
    });
    expect(issues).toEqual(
      expect.arrayContaining([
        { path: ["taxLabel"], code: "pattern" },
        { path: ["tax", "rate"], code: "pattern" },
        { path: ["tax", "allowedLineRates", 1], code: "pattern" },
        { path: ["tax", "allowedLineRates"], code: "tooManyItems", params: { max: 2 } },
      ]),
    );
    expect(validateConfig(genericSchema, { tax: { kind: "none", note: "" } })).toEqual(
      expect.arrayContaining([{ path: ["tax", "note"], code: "tooShort", params: { min: 1 } }]),
    );
  });

  it("rejects unknown properties and unknown enum options", () => {
    expect(validateConfig(genericSchema, { tax: { kind: "none" }, extra: true })).toEqual(
      expect.arrayContaining([{ path: ["extra"], code: "notAllowed" }]),
    );
    expect(
      validateConfig(genericSchema, {
        tax: { kind: "none" },
        reverseCharge: { mode: "bogus" },
      }),
    ).toEqual(expect.arrayContaining([{ path: ["reverseCharge", "mode"], code: "invalidOption" }]));
  });

  it("checks required fields inside the selected Italy branch", () => {
    expect(
      validateConfig(italySchema, {
        regime: "forfettario",
        socialSecurity: { kind: "cassa" },
        stampDuty: { charge: "client" },
      }),
    ).toEqual([{ path: ["socialSecurity", "preset"], code: "required" }]);
  });
});

describe("prepareConfig", () => {
  it("drops empty optional strings, unknown keys and fields from other branches", () => {
    const prepared = prepareConfig(genericSchema, {
      taxLabel: "VAT",
      tax: { kind: "none", note: "", rate: "20" },
      reverseCharge: { mode: "off", note: "Reverse charge", extra: "no" },
      unknown: 1,
    });
    expect(prepared).toEqual({
      taxLabel: "VAT",
      tax: { kind: "none" },
      reverseCharge: { mode: "off", note: "Reverse charge" },
    });
  });

  it("converts the API's config record and schema into typed JSON values", () => {
    expect(toConfigObject({ a: 1, b: { c: true }, bad: undefined })).toEqual({
      a: 1,
      b: { c: true },
    });
    expect(toJsonSchema("not a schema")).toEqual({});
  });
});
