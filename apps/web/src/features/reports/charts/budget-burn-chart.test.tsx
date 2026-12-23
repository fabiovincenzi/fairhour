// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it } from "vitest";

import en from "../../../../messages/en.json";
import { formatAmountDto } from "../totals";
import { BudgetBurnChart } from "./budget-burn-chart";
import type { BudgetBurnDto } from "./types";

const hoursBudgetId = "00000000-0000-4000-8000-000000000011";
const amountBudgetId = "00000000-0000-4000-8000-000000000012";
const websiteId = "00000000-0000-4000-8000-000000000021";
const appId = "00000000-0000-4000-8000-000000000022";

const burns: BudgetBurnDto[] = [
  {
    budgetId: hoursBudgetId,
    projectId: websiteId,
    kind: "hours",
    thresholds: ["0.5000"],
    budgetSeconds: "7200",
    budgetAmount: null,
    consumedSeconds: "3600",
    consumedAmount: null,
    otherAmounts: [],
    remainingSeconds: "3600",
    remainingAmount: null,
    ratio: "0.5000",
    crossed: ["0.5000"],
    status: {
      kind: "hours",
      budget: "7200",
      consumed: "3600",
      remaining: "3600",
      ratio: "0.5000",
      crossed: ["0.5000"],
    },
  },
  {
    budgetId: amountBudgetId,
    projectId: appId,
    kind: "amount",
    thresholds: ["1.0000"],
    budgetSeconds: null,
    budgetAmount: { amount: "40.00", currency: "EUR" },
    consumedSeconds: "10800",
    consumedAmount: { amount: "60.00", currency: "EUR" },
    otherAmounts: [{ amount: "90.00", currency: "USD" }],
    remainingSeconds: null,
    remainingAmount: { amount: "-20.00", currency: "EUR" },
    ratio: "1.5000",
    crossed: ["1.0000"],
    status: {
      kind: "amount",
      budget: { amount: "40.00", currency: "EUR" },
      consumed: { amount: "60.00", currency: "EUR" },
      remaining: { amount: "-20.00", currency: "EUR" },
      ratio: "1.5000",
      crossed: ["1.0000"],
    },
  },
];

const projects = [
  { id: websiteId, name: "Website" },
  { id: appId, name: "App" },
];

function renderChart(props: Partial<Parameters<typeof BudgetBurnChart>[0]> = {}): void {
  render(
    <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
      <BudgetBurnChart burns={burns} projects={projects} locale="en" {...props} />
    </NextIntlClientProvider>,
  );
}

afterEach(cleanup);

describe("BudgetBurnChart", () => {
  it("shows the chart and a table with exact consumption", () => {
    renderChart();

    expect(screen.getByRole("heading", { name: "Budget burn" })).toBeTruthy();
    expect(screen.getByRole("img", { name: "Budget burn" })).toBeTruthy();

    fireEvent.mouseDown(screen.getByRole("tab", { name: "Table" }));

    expect(screen.getByText("Website")).toBeTruthy();
    expect(screen.getByText("App")).toBeTruthy();
    expect(screen.getByText("Hours budget")).toBeTruthy();
    expect(screen.getByText("Amount budget")).toBeTruthy();
    expect(screen.getByText("50%")).toBeTruthy();
    expect(screen.getByText("150%")).toBeTruthy();
    const consumed = formatAmountDto({ amount: "60.00", currency: "EUR" }, "en");
    const budget = formatAmountDto({ amount: "40.00", currency: "EUR" }, "en");
    expect(screen.getAllByText(consumed).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(budget)).toBeTruthy();
    const other = formatAmountDto({ amount: "90.00", currency: "USD" }, "en");
    expect(screen.getByText(other)).toBeTruthy();
    expect(screen.getByText("2:00")).toBeTruthy();
  });

  it("has an empty message when there are no budgets", () => {
    renderChart({ burns: [] });

    expect(screen.getByText("No active budgets to chart.")).toBeTruthy();
  });
});
