// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it } from "vitest";

import en from "../../../../messages/en.json";
import { formatAmountDto } from "../totals";
import { EffectiveRateChart } from "./effective-rate-chart";

const rates = [
  {
    currency: "EUR" as const,
    seconds: "7200",
    amount: { amount: "120.00", currency: "EUR" as const },
    rate: { amount: "60.00", currency: "EUR" as const },
  },
  {
    currency: "USD" as const,
    seconds: "0",
    amount: { amount: "0", currency: "USD" as const },
    rate: null,
  },
];

function renderChart(props: Partial<Parameters<typeof EffectiveRateChart>[0]> = {}): void {
  render(
    <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
      <EffectiveRateChart rates={rates} locale="en" {...props} />
    </NextIntlClientProvider>,
  );
}

afterEach(cleanup);

describe("EffectiveRateChart", () => {
  it("shows the chart and a table with exact amounts and rates", () => {
    renderChart();

    expect(screen.getByRole("heading", { name: "Effective rate" })).toBeTruthy();
    expect(screen.getByRole("img", { name: "Effective rate" })).toBeTruthy();

    fireEvent.mouseDown(screen.getByRole("tab", { name: "Table" }));

    expect(screen.getByText("EUR")).toBeTruthy();
    expect(screen.getByText("USD")).toBeTruthy();
    expect(screen.getByText("2:00")).toBeTruthy();
    const rate = formatAmountDto({ amount: "60.00", currency: "EUR" }, "en");
    expect(screen.getByText(`${rate}/h`)).toBeTruthy();
    expect(screen.getByText("—")).toBeTruthy();
  });

  it("has an empty message when there is no rate", () => {
    renderChart({ rates: [] });

    expect(screen.getByText("No effective rate to chart.")).toBeTruthy();
  });
});
