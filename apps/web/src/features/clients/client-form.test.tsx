// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";

import en from "../../../messages/en.json";
import { ClientForm } from "./client-form";
import { emptyClientFormValues, clientToFormValues, type ClientDto } from "./client-form-model";

afterEach(cleanup);

function renderForm(props: Partial<Parameters<typeof ClientForm>[0]> = {}): {
  readonly onSubmit: ReturnType<typeof vi.fn>;
} {
  const onSubmit = vi.fn();
  render(
    <NextIntlClientProvider locale="en" messages={en}>
      <ClientForm
        mode="create"
        initialValues={emptyClientFormValues()}
        pending={false}
        onSubmit={onSubmit}
        onCancel={vi.fn()}
        {...props}
      />
    </NextIntlClientProvider>,
  );
  return { onSubmit };
}

const client: ClientDto = {
  id: "11111111-1111-4111-8111-111111111111",
  workspaceId: "22222222-2222-4222-8222-222222222222",
  name: "Existing",
  legalName: null,
  kind: "business",
  country: "IT",
  vatId: null,
  taxCode: null,
  email: null,
  phone: null,
  addressLine1: null,
  addressLine2: null,
  postalCode: null,
  city: null,
  province: null,
  pec: null,
  sdiCode: null,
  isWithholdingAgent: false,
  currency: "EUR",
  billingMode: "hourly",
  fixedAmount: null,
  hoursPerDay: null,
  halfDayMaxHours: null,
  roundingKind: "none",
  roundingMinutes: null,
  roundingDirection: null,
  roundingScope: "entry",
  paymentTermsDays: 30,
  notes: null,
  archivedAt: null,
  archivedBy: null,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
  createdBy: null,
  updatedBy: null,
};

describe("ClientForm", () => {
  it("submits an hourly client with a default rate", () => {
    const { onSubmit } = renderForm();
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Acme" } });
    fireEvent.change(screen.getByLabelText("Currency"), { target: { value: "USD" } });
    fireEvent.change(screen.getByLabelText(/Default hourly rate/), {
      target: { value: "75.50" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create client" }));

    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({
        name: "Acme",
        currency: "USD",
        billingMode: "hourly",
        roundingKind: "none",
      }),
      "75.50",
    );
  });

  it("shows the form error and highlights invalid fields", () => {
    const { onSubmit } = renderForm();
    fireEvent.click(screen.getByRole("button", { name: "Create client" }));

    expect(screen.getAllByRole("alert").length).toBeGreaterThan(0);
    expect(screen.getAllByText("This value is not valid.").length).toBeGreaterThan(0);
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("shows fixed and day-rate fields and validates them with the API schema", () => {
    const { onSubmit } = renderForm();
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Retainer" } });
    fireEvent.change(screen.getByLabelText("Billing mode"), { target: { value: "fixed" } });
    fireEvent.click(screen.getByRole("button", { name: "Create client" }));

    expect(screen.getAllByText("This value is not valid.").length).toBeGreaterThan(0);
    expect(onSubmit).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText("Fixed amount"), { target: { value: "1500.00" } });
    fireEvent.click(screen.getByRole("button", { name: "Create client" }));
    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({
        name: "Retainer",
        billingMode: "fixed",
        fixedAmount: { amount: "1500.00", currency: "EUR" },
      }),
      null,
    );

    fireEvent.change(screen.getByLabelText("Billing mode"), { target: { value: "day-rate" } });
    expect(screen.getByLabelText("Hours per day")).toBeTruthy();
    expect(screen.getByLabelText("Half-day maximum hours")).toBeTruthy();
  });

  it("prefills an existing client and calls cancel", () => {
    const onCancel = vi.fn();
    renderForm({
      mode: "edit",
      initialValues: clientToFormValues(client, "60"),
      onCancel,
    });
    expect(screen.getByLabelText<HTMLInputElement>("Name").value).toBe("Existing");
    expect(screen.getByLabelText<HTMLInputElement>(/Default hourly rate/).value).toBe("60");

    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it("reveals rounding step and direction when rounding is enabled", () => {
    renderForm();
    fireEvent.change(screen.getByLabelText("Duration rounding"), { target: { value: "step" } });
    expect(screen.getByLabelText("Rounding step")).toBeTruthy();
    expect(screen.getByLabelText("Rounding direction")).toBeTruthy();
  });

  it("previews the example amount and updates it when the currency changes", () => {
    renderForm();
    const preview = screen.getByRole("status", { name: "Amount preview" });
    expect(preview.textContent).toMatch(/€\s?1,234\.50/);

    fireEvent.change(screen.getByLabelText("Currency"), { target: { value: "CHF" } });
    expect(preview.textContent).toMatch(/CHF\s1,234\.50/);

    fireEvent.change(screen.getByLabelText("Currency"), { target: { value: "JPY" } });
    expect(preview.textContent).toMatch(/¥\s?123,450/);
  });
});
