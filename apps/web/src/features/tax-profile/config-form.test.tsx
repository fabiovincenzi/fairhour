// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { useState, type SyntheticEvent } from "react";
import { afterEach, describe, expect, it } from "vitest";

import en from "../../../messages/en.json";
import { TaxConfigForm } from "./config-form";
import {
  createDefaultConfig,
  toJsonSchema,
  validateConfig,
  type JsonObject,
  type ValidationIssue,
} from "./schema";

afterEach(cleanup);

const schema = toJsonSchema({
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
            rate: { type: "string", pattern: "^[0-9]+$" },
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
    withholding: {
      type: "object",
      properties: {
        label: { type: "string", default: "Withholding tax", minLength: 1 },
        rate: { type: "string", pattern: "^[0-9]+$" },
        appliesTo: {
          type: "string",
          enum: ["withholding-agents", "business-clients"],
          default: "withholding-agents",
        },
      },
      required: ["rate"],
      additionalProperties: false,
    },
  },
  required: ["tax"],
  additionalProperties: false,
});

function Harness({ initial }: { readonly initial: JsonObject }) {
  const [value, setValue] = useState<JsonObject>(initial);
  const [issues, setIssues] = useState<readonly ValidationIssue[]>([]);

  function submit(event: SyntheticEvent<HTMLFormElement>): void {
    event.preventDefault();
    setIssues(validateConfig(schema, value));
  }

  return (
    <NextIntlClientProvider locale="en" messages={en}>
      <form onSubmit={submit}>
        <TaxConfigForm schema={schema} value={value} issues={issues} onChange={setValue} />
        <button type="submit">Save</button>
      </form>
      <output data-testid="value">{JSON.stringify(value)}</output>
    </NextIntlClientProvider>
  );
}

function currentValue(): JsonObject {
  return JSON.parse(screen.getByTestId("value").textContent) as JsonObject;
}

describe("TaxConfigForm", () => {
  it("generates a form from the schema and switches discriminated branches", () => {
    render(<Harness initial={createDefaultConfig(schema)} />);
    expect(screen.getByLabelText<HTMLInputElement>("Tax label").value).toBe("VAT");

    fireEvent.change(screen.getByLabelText("Tax"), { target: { value: "rate" } });
    fireEvent.change(screen.getByLabelText("Rate"), { target: { value: "20" } });
    expect(screen.getByRole("group", { name: "Allowed line rates" })).toBeTruthy();
    expect(currentValue()).toMatchObject({ tax: { kind: "rate", rate: "20" } });

    fireEvent.change(screen.getByLabelText("Tax"), { target: { value: "none" } });
    expect(screen.getAllByLabelText("Note")).toHaveLength(2);
    expect(currentValue()).toMatchObject({ tax: { kind: "none" } });
    expect(currentValue().tax).not.toHaveProperty("rate");
  });

  it("shows validation errors from the schema inline", () => {
    render(<Harness initial={createDefaultConfig(schema)} />);
    fireEvent.change(screen.getByLabelText("Tax label"), { target: { value: "" } });
    fireEvent.change(screen.getByLabelText("Tax"), { target: { value: "rate" } });
    fireEvent.change(screen.getByLabelText("Rate"), { target: { value: "abc" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(screen.getByText("Use at least 1 characters.")).toBeTruthy();
    expect(screen.getByText("The value has an unexpected format.")).toBeTruthy();
    expect(screen.getAllByRole("alert").length).toBe(2);

    fireEvent.change(screen.getByLabelText("Tax label"), { target: { value: "VAT" } });
    fireEvent.change(screen.getByLabelText("Rate"), { target: { value: "20" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.queryByText("Use at least 1 characters.")).toBeNull();
    expect(screen.queryByText("The value has an unexpected format.")).toBeNull();
  });

  it("omits optional fields that are not configured and validates when enabled", () => {
    render(<Harness initial={createDefaultConfig(schema)} />);
    const toggle = screen.getByLabelText("Configure Withholding tax");
    expect(screen.queryByLabelText("Rate")).toBeNull();

    fireEvent.click(toggle);
    expect(currentValue().withholding).toEqual({
      label: "Withholding tax",
      rate: "",
      appliesTo: "withholding-agents",
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByText("The value has an unexpected format.")).toBeTruthy();

    fireEvent.change(screen.getByLabelText("Rate"), { target: { value: "20" } });
    fireEvent.change(screen.getByLabelText("Applies to"), {
      target: { value: "business-clients" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(currentValue().withholding).toMatchObject({
      rate: "20",
      appliesTo: "business-clients",
    });

    fireEvent.click(screen.getByLabelText("Configure Withholding tax"));
    expect(currentValue()).not.toHaveProperty("withholding");
  });

  it("adds and removes array items and respects maxItems", () => {
    render(<Harness initial={createDefaultConfig(schema)} />);
    fireEvent.change(screen.getByLabelText("Tax"), { target: { value: "rate" } });
    const add = screen.getByRole("button", { name: "Add Allowed line rates" });

    fireEvent.click(add);
    expect(screen.getByLabelText("Allowed line rates 1")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Allowed line rates 1"), { target: { value: "10" } });
    expect(currentValue().tax).toMatchObject({ allowedLineRates: ["10"] });

    fireEvent.click(add);
    expect(screen.getByLabelText("Allowed line rates 2")).toBeTruthy();
    expect(add).toHaveProperty("disabled", true);
    fireEvent.click(screen.getByRole("button", { name: "Remove Allowed line rates 1" }));
    expect(currentValue().tax).toMatchObject({ allowedLineRates: [""] });
  });

  it("renders boolean fields as checkboxes", () => {
    const booleanSchema = toJsonSchema({
      type: "object",
      properties: { enabled: { type: "boolean", default: true } },
    });
    function BooleanHarness() {
      const [value, setValue] = useState<JsonObject>({ enabled: true });
      return (
        <NextIntlClientProvider locale="en" messages={en}>
          <TaxConfigForm schema={booleanSchema} value={value} issues={[]} onChange={setValue} />
        </NextIntlClientProvider>
      );
    }
    render(<BooleanHarness />);
    const checkbox = screen.getByLabelText<HTMLInputElement>("Enabled");
    expect(checkbox.checked).toBe(true);
    fireEvent.click(checkbox);
    expect(checkbox.checked).toBe(false);
  });
});
