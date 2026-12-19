// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";

import en from "../../../messages/en.json";
import { ProjectForm } from "./project-form";
import type { ClientDto, ProjectDto } from "./types";

afterEach(cleanup);

const client = {
  id: "client-1",
  name: "Acme",
  currency: "EUR",
  archivedAt: null,
} as unknown as ClientDto;

function renderForm(props: Partial<Parameters<typeof ProjectForm>[0]> = {}): {
  readonly onSubmit: ReturnType<typeof vi.fn>;
} {
  const onSubmit = vi.fn();
  render(
    <NextIntlClientProvider locale="en" messages={en}>
      <ProjectForm clients={[client]} onSubmit={onSubmit} {...props} />
    </NextIntlClientProvider>,
  );
  return { onSubmit };
}

describe("ProjectForm", () => {
  it("submits an hourly project with the selected client defaults", () => {
    const { onSubmit } = renderForm();
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Website" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({
        clientId: "client-1",
        name: "Website",
        currency: "EUR",
        billingMode: "hourly",
        fixedAmount: null,
        hoursPerDay: null,
        halfDayMaxHours: null,
        roundingKind: "none",
      }),
    );
  });

  it("requires and submits a fixed amount for fixed-price projects", () => {
    const { onSubmit } = renderForm();
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Retainer" } });
    fireEvent.change(screen.getByLabelText("Billing mode"), { target: { value: "fixed" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    expect(screen.getByText("Enter the fixed amount.")).toBeTruthy();
    expect(onSubmit).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText("Fixed amount"), { target: { value: "1500.00" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({
        name: "Retainer",
        billingMode: "fixed",
        fixedAmount: { amount: "1500.00", currency: "EUR" },
      }),
    );
  });

  it("shows day-rate hours fields and calls cancel", () => {
    const onCancel = vi.fn();
    renderForm({ onCancel });
    fireEvent.change(screen.getByLabelText("Billing mode"), { target: { value: "day-rate" } });
    expect(screen.getByLabelText("Hours per day")).toBeTruthy();
    expect(screen.getByLabelText("Half-day maximum hours")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it("prefills an existing project for editing", () => {
    const onSubmit = vi.fn();
    const initial: ProjectDto = {
      id: "project-1",
      workspaceId: "workspace-1",
      clientId: "client-1",
      name: "Existing",
      code: "EX",
      description: "A description",
      currency: "EUR",
      billingMode: "fixed",
      fixedAmount: { amount: "1500.00", currency: "EUR" },
      hoursPerDay: null,
      halfDayMaxHours: null,
      roundingKind: "none",
      roundingMinutes: null,
      roundingDirection: null,
      roundingScope: "entry",
      isBillable: true,
      color: null,
      startsOn: null,
      endsOn: null,
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
      createdBy: null,
      updatedBy: null,
      archivedAt: null,
      archivedBy: null,
    };
    renderForm({ clients: [client], initial, onSubmit });
    expect(screen.getByLabelText<HTMLInputElement>("Name").value).toBe("Existing");
    expect(screen.getByLabelText<HTMLInputElement>("Fixed amount").value).toBe("1500.00");
  });
});
