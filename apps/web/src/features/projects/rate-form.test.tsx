// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";

import en from "../../../messages/en.json";
import { RateForm } from "./rate-form";

afterEach(cleanup);

describe("RateForm", () => {
  it("submits a project rate override", () => {
    const onSubmit = vi.fn();
    render(
      <NextIntlClientProvider locale="en" messages={en}>
        <RateForm
          target={{ scope: "project", projectId: "project-1" }}
          defaultCurrency="EUR"
          defaultUnit="hour"
          onSubmit={onSubmit}
        />
      </NextIntlClientProvider>,
    );
    fireEvent.change(screen.getByLabelText("Amount"), { target: { value: "70" } });
    fireEvent.click(screen.getByRole("button", { name: "Save rate" }));
    expect(onSubmit).toHaveBeenCalledWith({
      scope: "project",
      projectId: "project-1",
      unit: "hour",
      amount: "70",
      currency: "EUR",
    });
  });

  it("submits a task rate in another unit and validates the amount", () => {
    const onSubmit = vi.fn();
    render(
      <NextIntlClientProvider locale="en" messages={en}>
        <RateForm
          target={{ scope: "task", taskId: "task-1" }}
          defaultCurrency="EUR"
          defaultUnit="day"
          onSubmit={onSubmit}
        />
      </NextIntlClientProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Save rate" }));
    expect(screen.getByText("Enter a valid rate.")).toBeTruthy();
    expect(onSubmit).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText("Amount"), { target: { value: "500" } });
    fireEvent.click(screen.getByRole("button", { name: "Save rate" }));
    expect(onSubmit).toHaveBeenCalledWith({
      scope: "task",
      taskId: "task-1",
      unit: "day",
      amount: "500",
      currency: "EUR",
    });
  });
});
