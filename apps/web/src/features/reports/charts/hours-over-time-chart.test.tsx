// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it } from "vitest";

import en from "../../../../messages/en.json";
import { HoursOverTimeChart } from "./hours-over-time-chart";

const groups = [
  {
    key: "2026-03-29",
    label: null,
    seconds: "7200",
    billableSeconds: "3600",
    amounts: [],
  },
  {
    key: "2026-03-30",
    label: null,
    seconds: "3600",
    billableSeconds: "0",
    amounts: [],
  },
];

function renderChart(props: Partial<Parameters<typeof HoursOverTimeChart>[0]> = {}): void {
  render(
    <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
      <HoursOverTimeChart groups={groups} groupBy="day" locale="en" {...props} />
    </NextIntlClientProvider>,
  );
}

afterEach(cleanup);

describe("HoursOverTimeChart", () => {
  it("shows the chart with an accessible label and a table alternative", () => {
    renderChart();

    expect(screen.getByRole("heading", { name: "Hours over time" })).toBeTruthy();
    expect(screen.getByRole("img", { name: "Hours over time" })).toBeTruthy();

    fireEvent.mouseDown(screen.getByRole("tab", { name: "Table" }));

    expect(screen.getByRole("table")).toBeTruthy();
    expect(screen.getAllByText("2:00")).toHaveLength(1);
    expect(screen.getAllByText("1:00")).toHaveLength(2);
    expect(screen.getAllByText("0:00")).toHaveLength(1);
  });

  it("has an empty message when there is no data", () => {
    renderChart({ groups: [] });

    expect(screen.getByText("No hours to chart.")).toBeTruthy();
  });
});
