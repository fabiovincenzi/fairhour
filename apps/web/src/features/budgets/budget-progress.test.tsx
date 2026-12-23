// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it } from "vitest";

import en from "../../../messages/en.json";
import { BudgetProgressBar } from "./budget-progress";
import type { BudgetStatusDto } from "./types";

afterEach(cleanup);

function renderStatus(status: BudgetStatusDto) {
  render(
    <NextIntlClientProvider locale="en" messages={en}>
      <BudgetProgressBar status={status} />
    </NextIntlClientProvider>,
  );
}

describe("BudgetProgressBar", () => {
  it("shows an hours budget with an accessible text alternative", () => {
    renderStatus({
      kind: "hours",
      budget: "360000",
      consumed: "180000",
      remaining: "180000",
      ratio: "0.5000",
      crossed: [],
    });

    const bar = screen.getByRole("progressbar", { name: "Budget burn" });
    expect(bar.getAttribute("aria-valuemin")).toBe("0");
    expect(bar.getAttribute("aria-valuemax")).toBe("100");
    expect(bar.getAttribute("aria-valuenow")).toBe("50");
    expect(bar.getAttribute("aria-valuetext")).toBe("50 h of 100 h used (50%). 50 h remaining.");
    expect(screen.getByText("50 h of 100 h used (50%)")).toBeTruthy();
    expect(screen.getByText("50 h remaining")).toBeTruthy();
  });

  it("shows an over-budget amount and caps the bar at 100%", () => {
    renderStatus({
      kind: "amount",
      budget: { amount: "100.00", currency: "EUR" },
      consumed: { amount: "200.00", currency: "EUR" },
      remaining: { amount: "-100.00", currency: "EUR" },
      ratio: "2.0000",
      crossed: ["0.8000", "1.0000"],
    });

    const bar = screen.getByRole("progressbar", { name: "Budget burn" });
    expect(bar.getAttribute("aria-valuenow")).toBe("100");
    const alternative = bar.getAttribute("aria-valuetext") ?? "";
    expect(alternative).toContain("200%");
    expect(alternative).toContain("over budget");
    expect(screen.getByText(/€200\.00 of €100\.00 used \(200%\)/)).toBeTruthy();
    expect(screen.getByText(/€100\.00 over budget/)).toBeTruthy();
  });
});
