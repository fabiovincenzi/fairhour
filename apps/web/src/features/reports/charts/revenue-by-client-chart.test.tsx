// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it } from "vitest";

import en from "../../../../messages/en.json";
import { formatAmountDto } from "../totals";
import type { ReportGroupDto } from "../types";
import { RevenueByClientChart } from "./revenue-by-client-chart";

const groups: readonly ReportGroupDto[] = [
  {
    key: "client-1",
    label: "Acme",
    seconds: "7200",
    billableSeconds: "7200",
    amounts: [
      { amount: "80.00", currency: "EUR" },
      { amount: "10.00", currency: "USD" },
    ],
  },
  {
    key: "unassigned",
    label: null,
    seconds: "3600",
    billableSeconds: "0",
    amounts: [],
  },
];

function renderChart(props: Partial<Parameters<typeof RevenueByClientChart>[0]> = {}): void {
  render(
    <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
      <RevenueByClientChart groups={groups} locale="en" {...props} />
    </NextIntlClientProvider>,
  );
}

afterEach(cleanup);

describe("RevenueByClientChart", () => {
  it("shows the chart and an exact multi-currency table alternative", () => {
    renderChart();

    expect(screen.getByRole("heading", { name: "Revenue by client" })).toBeTruthy();
    expect(screen.getByRole("img", { name: "Revenue by client" })).toBeTruthy();

    fireEvent.mouseDown(screen.getByRole("tab", { name: "Table" }));

    expect(screen.getByText("Acme")).toBeTruthy();
    expect(screen.getByText("Unassigned")).toBeTruthy();
    expect(
      screen.getByText(formatAmountDto({ amount: "80.00", currency: "EUR" }, "en")),
    ).toBeTruthy();
    expect(
      screen.getByText(formatAmountDto({ amount: "10.00", currency: "USD" }, "en")),
    ).toBeTruthy();
    expect(screen.getByText("—")).toBeTruthy();
  });

  it("has an empty message when there are no amounts", () => {
    renderChart({ groups: groups.slice(1) });

    expect(screen.getByText("No billable amounts to chart.")).toBeTruthy();
  });
});
