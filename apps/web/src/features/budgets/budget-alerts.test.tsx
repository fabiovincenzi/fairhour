// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it } from "vitest";

import en from "../../../messages/en.json";
import { BudgetAlerts } from "./budget-alerts";
import type { BudgetStatusDto } from "./types";

afterEach(cleanup);

function hoursStatus(consumedHours: number, crossed: readonly string[]): BudgetStatusDto {
  const consumed = BigInt(consumedHours) * 3600n;
  return {
    kind: "hours",
    budget: "360000",
    consumed: consumed.toString(),
    remaining: (360000n - consumed).toString(),
    ratio: "0.0000",
    crossed: [...crossed],
  };
}

function alertElement(value: BudgetStatusDto | undefined) {
  return (
    <NextIntlClientProvider locale="en" messages={en}>
      <BudgetAlerts budgetId="budget-1" projectName="Alpha" status={value} />
    </NextIntlClientProvider>
  );
}

function renderAlert(status: BudgetStatusDto | undefined) {
  const result = render(alertElement(status));
  return {
    setStatus: (value: BudgetStatusDto | undefined) => {
      result.rerender(alertElement(value));
    },
  };
}

describe("BudgetAlerts", () => {
  it("shows no toast for thresholds already crossed when the page opens", () => {
    renderAlert(hoursStatus(90, ["0.8000"]));
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("toasts when a new entry crosses a threshold and can be dismissed", async () => {
    const view = renderAlert(hoursStatus(70, []));
    view.setStatus(hoursStatus(85, ["0.8000"]));

    await waitFor(() => {
      const toast = screen.getByRole("status");
      expect(toast.textContent).toContain("Budget alert: 80% reached");
      expect(toast.textContent).toContain("Alpha has crossed the 80% budget threshold.");
    });

    fireEvent.click(screen.getByRole("button", { name: "Close notification" }));
    await waitFor(() => {
      expect(screen.queryByRole("status")).toBeNull();
    });
  });

  it("alerts at 100% only when consumption grows past it", async () => {
    const view = renderAlert(hoursStatus(85, ["0.8000"]));
    view.setStatus(hoursStatus(105, ["0.8000", "1.0000"]));

    await waitFor(() => {
      const toast = screen.getByRole("status");
      expect(toast.textContent).toContain("Budget alert: 100% reached");
      expect(toast.textContent).toContain("Alpha has crossed the 100% budget threshold.");
    });
  });
});
