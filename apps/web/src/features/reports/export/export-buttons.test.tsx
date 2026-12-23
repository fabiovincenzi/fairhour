// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";

import en from "../../../../messages/en.json";
import type { ReportFilters } from "../filters";
import { ReportExportButtons } from "./export-buttons";

const clientId = "00000000-0000-4000-8000-000000000001";

const filters: ReportFilters = {
  period: "custom",
  from: "2026-03-01",
  to: "2026-03-31",
  groupBy: "day",
  clientId,
  projectId: null,
  taskId: null,
  tagIds: [],
  billable: "all",
};

function renderButtons(value: ReportFilters = filters): void {
  render(
    <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
      <ReportExportButtons filters={value} />
    </NextIntlClientProvider>,
  );
}

afterEach(cleanup);

describe("ReportExportButtons", () => {
  it("downloads the PDF and CSV for the active filters", () => {
    const clicked: HTMLAnchorElement[] = [];
    const spy = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      clicked.push(this);
    });
    renderButtons();

    fireEvent.click(screen.getByRole("button", { name: "Export PDF" }));
    const pdf = clicked.at(-1);
    expect(pdf?.getAttribute("href")).toContain("/api/reports/export?");
    expect(pdf?.getAttribute("href")).toContain("format=pdf");
    expect(pdf?.getAttribute("href")).toContain(`clientId=${clientId}`);
    expect(pdf?.download).toBe("timesheet-2026-03-01-2026-03-31.pdf");

    fireEvent.click(screen.getByRole("button", { name: "Export CSV" }));
    const csv = clicked.at(-1);
    expect(csv?.getAttribute("href")).toContain("format=csv");
    expect(csv?.download).toBe("report-2026-03-01-2026-03-31.csv");
    spy.mockRestore();
  });

  it("disables both exports for a reversed date range", () => {
    renderButtons({ ...filters, from: "2026-04-01", to: "2026-03-01" });
    expect(screen.getByRole("button", { name: "Export PDF" })).toHaveProperty("disabled", true);
    expect(screen.getByRole("button", { name: "Export CSV" })).toHaveProperty("disabled", true);
  });
});
