// @vitest-environment jsdom

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import en from "../../../../messages/en.json";
import type { ReportFilters } from "../filters";
import type { ReportGroupDto } from "../types";
import { ReportCharts } from "./report-charts";

const clientId = "00000000-0000-4000-8000-000000000001";
const projectId = "00000000-0000-4000-8000-000000000002";
const tagId = "00000000-0000-4000-8000-000000000003";
const budgetId = "00000000-0000-4000-8000-000000000004";

const mocks = vi.hoisted(() => ({
  reportsQuery: vi.fn<(input: unknown) => Promise<unknown>>(),
  reportsByClient: vi.fn<(input: unknown) => Promise<unknown>>(),
  effectiveRate: vi.fn<(input: unknown) => Promise<unknown>>(),
  budgetBurn: vi.fn<(input: unknown) => Promise<unknown>>(),
}));

vi.mock("../../../lib/trpc/client", () => {
  const query = (fn: (input: unknown) => Promise<unknown>, key: string) => ({
    queryOptions: (input: unknown, options: Record<string, unknown> = {}) => ({
      queryKey: [key, input],
      queryFn: () => fn(input),
      ...options,
    }),
  });
  const trpc = {
    reports: {
      query: query(mocks.reportsQuery, "reports"),
      byClient: query(mocks.reportsByClient, "reportsByClient"),
      effectiveRate: query(mocks.effectiveRate, "effectiveRate"),
      budgetBurn: query(mocks.budgetBurn, "budgetBurn"),
    },
  };
  return { useTRPC: () => trpc };
});

const groups: readonly ReportGroupDto[] = [
  {
    key: "2026-03-29",
    label: null,
    seconds: "7200",
    billableSeconds: "3600",
    amounts: [{ amount: "80.00", currency: "EUR" }],
  },
];

const filters: ReportFilters = {
  period: "custom",
  from: "2026-03-01",
  to: "2026-03-31",
  groupBy: "project",
  clientId,
  projectId,
  tagIds: [tagId],
  taskId: null,
  billable: "billable",
};

function renderCharts(props: Partial<Parameters<typeof ReportCharts>[0]> = {}): void {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
      <QueryClientProvider client={queryClient}>
        <ReportCharts
          filters={filters}
          groups={groups}
          projects={[{ id: projectId, name: "Website" }]}
          locale="en"
          {...props}
        />
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );
}

beforeEach(() => {
  mocks.reportsQuery.mockReset();
  mocks.reportsByClient.mockReset();
  mocks.effectiveRate.mockReset();
  mocks.budgetBurn.mockReset();
  mocks.reportsQuery.mockResolvedValue(groups);
  mocks.reportsByClient.mockResolvedValue([
    {
      key: clientId,
      label: "Acme",
      seconds: "7200",
      billableSeconds: "7200",
      amounts: [{ amount: "80.00", currency: "EUR" }],
    },
  ]);
  mocks.effectiveRate.mockResolvedValue([
    {
      currency: "EUR",
      seconds: "7200",
      amount: { amount: "80.00", currency: "EUR" },
      rate: { amount: "40.00", currency: "EUR" },
    },
  ]);
  mocks.budgetBurn.mockResolvedValue([
    {
      budgetId,
      projectId,
      kind: "hours",
      thresholds: ["0.5000"],
      budgetSeconds: "7200",
      budgetAmount: null,
      consumedSeconds: "7200",
      consumedAmount: null,
      otherAmounts: [],
      remainingSeconds: "0",
      remainingAmount: null,
      ratio: "1.0000",
      crossed: ["0.5000", "1.0000"],
      status: {
        kind: "hours",
        budget: "7200",
        consumed: "7200",
        remaining: "0",
        ratio: "1.0000",
        crossed: ["0.5000", "1.0000"],
      },
    },
  ]);
});

afterEach(cleanup);

describe("ReportCharts", () => {
  it("queries each chart with the active filters and renders all four charts", async () => {
    renderCharts();

    await waitFor(() => {
      expect(screen.getByRole("img", { name: "Revenue by client" })).toBeTruthy();
    });
    expect(screen.getByRole("img", { name: "Hours over time" })).toBeTruthy();
    expect(screen.getByRole("img", { name: "Effective rate" })).toBeTruthy();
    expect(screen.getByRole("img", { name: "Budget burn" })).toBeTruthy();

    const filterInput = {
      from: filters.from,
      to: filters.to,
      clientId,
      projectId,
      tagIds: [tagId],
      billable: true,
    };
    expect(mocks.reportsQuery).toHaveBeenCalledWith({ ...filterInput, groupBy: "day" });
    expect(mocks.reportsByClient).toHaveBeenCalledWith(filterInput);
    expect(mocks.effectiveRate).toHaveBeenCalledWith(filterInput);
    expect(mocks.budgetBurn).toHaveBeenCalledWith({
      from: filters.from,
      to: filters.to,
      projectId,
    });
  });

  it("reuses the report groups for the time chart when already grouped by time", () => {
    renderCharts({ filters: { ...filters, groupBy: "day" } });

    expect(mocks.reportsQuery).not.toHaveBeenCalled();
  });
});
