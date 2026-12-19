// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";

import en from "../../../messages/en.json";
import { BudgetForm } from "./budget-form";

afterEach(cleanup);

function renderForm(props: Partial<Parameters<typeof BudgetForm>[0]> = {}) {
  const onSubmit = vi.fn();
  render(
    <NextIntlClientProvider locale="en" messages={en}>
      <BudgetForm projectId="project-1" defaultCurrency="EUR" onSubmit={onSubmit} {...props} />
    </NextIntlClientProvider>,
  );
  return { onSubmit };
}

describe("BudgetForm", () => {
  it("submits an hours budget with thresholds", () => {
    const { onSubmit } = renderForm();
    fireEvent.change(screen.getByLabelText("Budget hours"), { target: { value: "40" } });
    fireEvent.click(screen.getByRole("button", { name: "Save budget" }));
    expect(onSubmit).toHaveBeenCalledWith({
      projectId: "project-1",
      kind: "hours",
      seconds: "144000",
      thresholds: ["0.8", "1"],
    });
  });

  it("submits an amount budget", () => {
    const { onSubmit } = renderForm();
    fireEvent.change(screen.getByLabelText("Budget type"), { target: { value: "amount" } });
    fireEvent.change(screen.getByLabelText("Budget amount"), { target: { value: "1000.00" } });
    fireEvent.click(screen.getByRole("button", { name: "Save budget" }));
    expect(onSubmit).toHaveBeenCalledWith({
      projectId: "project-1",
      kind: "amount",
      amount: { amount: "1000.00", currency: "EUR" },
      thresholds: ["0.8", "1"],
    });
  });

  it("shows validation errors and offers removal for an existing budget", () => {
    const onSubmit = vi.fn();
    const onRemove = vi.fn();
    render(
      <NextIntlClientProvider locale="en" messages={en}>
        <BudgetForm
          projectId="project-1"
          defaultCurrency="EUR"
          existing={{
            id: "budget-1",
            workspaceId: "workspace-1",
            projectId: "project-1",
            kind: "hours",
            seconds: "144000",
            amount: null,
            thresholds: ["0.8", "1"],
            createdAt: "2026-01-01T00:00:00.000Z",
            updatedAt: "2026-01-01T00:00:00.000Z",
            createdBy: null,
            updatedBy: null,
            archivedAt: null,
            archivedBy: null,
          }}
          onSubmit={onSubmit}
          onRemove={onRemove}
        />
      </NextIntlClientProvider>,
    );
    fireEvent.change(screen.getByLabelText("Budget hours"), { target: { value: "0" } });
    fireEvent.click(screen.getByRole("button", { name: "Save budget" }));
    expect(screen.getByText("Enter a valid budget.")).toBeTruthy();
    expect(onSubmit).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Remove budget" }));
    expect(onRemove).toHaveBeenCalledTimes(1);
  });
});
