// @vitest-environment jsdom

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import en from "../../../messages/en.json";
import { presetRange } from "./filters";
import { ReportsScreen } from "./reports-screen";
import { localDateOfInstant } from "../entries/time";

const clientId = "00000000-0000-4000-8000-000000000001";
const projectId = "00000000-0000-4000-8000-000000000002";
const taskId = "00000000-0000-4000-8000-000000000003";
const tagId = "00000000-0000-4000-8000-000000000004";

const mocks = vi.hoisted(() => ({
  replace: vi.fn<(url: string) => void>(),
  reportsQuery: vi.fn<(input: unknown) => Promise<unknown>>(),
  reportsByClient: vi.fn<(input: unknown) => Promise<unknown>>(),
  effectiveRate: vi.fn<(input: unknown) => Promise<unknown>>(),
  budgetBurn: vi.fn<(input: unknown) => Promise<unknown>>(),
  clientsList: vi.fn<(input: unknown) => Promise<unknown>>(),
  projectsList: vi.fn<(input: unknown) => Promise<unknown>>(),
  tasksList: vi.fn<(input: unknown) => Promise<unknown>>(),
  tagsList: vi.fn<(input: unknown) => Promise<unknown>>(),
}));

let searchParams = new URLSearchParams();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: mocks.replace }),
  usePathname: () => "/reports",
  useSearchParams: () => searchParams,
}));

vi.mock("../../lib/trpc/client", () => {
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
    clients: { list: query(mocks.clientsList, "clients") },
    projects: { list: query(mocks.projectsList, "projects") },
    tasks: { list: query(mocks.tasksList, "tasks") },
    tags: { list: query(mocks.tagsList, "tags") },
  };
  return { useTRPC: () => trpc };
});

function renderScreen(): void {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
      <QueryClientProvider client={queryClient}>
        <ReportsScreen />
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );
}

function lastReplaceQuery(): URLSearchParams {
  const arg = mocks.replace.mock.calls.at(-1)?.[0] ?? "";
  const index = arg.indexOf("?");
  return new URLSearchParams(index === -1 ? "" : arg.slice(index + 1));
}

beforeEach(() => {
  searchParams = new URLSearchParams();
  mocks.replace.mockReset();
  mocks.reportsQuery.mockReset();
  mocks.reportsByClient.mockReset();
  mocks.effectiveRate.mockReset();
  mocks.budgetBurn.mockReset();
  mocks.clientsList.mockReset();
  mocks.projectsList.mockReset();
  mocks.tasksList.mockReset();
  mocks.tagsList.mockReset();

  mocks.clientsList.mockResolvedValue({
    items: [{ id: clientId, name: "Acme" }],
    nextCursor: null,
  });
  mocks.projectsList.mockResolvedValue({
    items: [{ id: projectId, name: "Website", clientId }],
    nextCursor: null,
  });
  mocks.tasksList.mockResolvedValue({
    items: [{ id: taskId, name: "Design", projectId }],
    nextCursor: null,
  });
  mocks.tagsList.mockResolvedValue({
    items: [{ id: tagId, name: "Urgent" }],
    nextCursor: null,
  });
  mocks.reportsQuery.mockResolvedValue([
    {
      key: "2026-03-29",
      label: null,
      seconds: "7200",
      billableSeconds: "3600",
      amounts: [{ amount: "80.00", currency: "EUR" }],
    },
    {
      key: "2026-03-30",
      label: null,
      seconds: "3600",
      billableSeconds: "0",
      amounts: [],
    },
  ]);
  mocks.reportsByClient.mockResolvedValue([]);
  mocks.effectiveRate.mockResolvedValue([]);
  mocks.budgetBurn.mockResolvedValue([]);
});

afterEach(cleanup);

describe("ReportsScreen", () => {
  it("runs the URL filters through the reports API and shows totals", async () => {
    searchParams = new URLSearchParams({
      period: "custom",
      from: "2026-03-28",
      to: "2026-03-30",
      groupBy: "project",
      clientId,
      projectId,
      billable: "true",
    });
    searchParams.append("tag", tagId);

    renderScreen();

    expect(await screen.findByText("3 h")).toBeTruthy();
    expect(screen.getByText("1 h")).toBeTruthy();
    expect(screen.getAllByText("€80.00")).toHaveLength(2);
    expect(screen.getByRole("heading", { name: "Report groups" })).toBeTruthy();

    expect(mocks.reportsQuery).toHaveBeenCalledWith({
      from: "2026-03-28",
      to: "2026-03-30",
      groupBy: "project",
      clientId,
      projectId,
      tagIds: [tagId],
      billable: true,
    });
  });

  it("writes period changes back to the URL", async () => {
    renderScreen();
    await screen.findByText("3 h");

    fireEvent.click(screen.getByRole("button", { name: "Month" }));

    const today = localDateOfInstant(new Date().toISOString(), "UTC");
    const range = presetRange("month", today);
    const params = lastReplaceQuery();
    expect(params.get("period")).toBe("month");
    expect(params.get("from")).toBe(range.from);
    expect(params.get("to")).toBe(range.to);
    expect(params.get("groupBy")).toBe("day");
  });

  it("writes billable, tag and custom date filters to the URL", async () => {
    renderScreen();
    await screen.findByText("3 h");

    fireEvent.change(screen.getByLabelText("Billable status"), {
      target: { value: "nonBillable" },
    });
    expect(lastReplaceQuery().get("billable")).toBe("false");

    fireEvent.click(screen.getByLabelText("Urgent"));
    expect(lastReplaceQuery().getAll("tag")).toEqual([tagId]);

    fireEvent.change(screen.getByLabelText("From"), { target: { value: "2026-04-01" } });
    expect(lastReplaceQuery().get("period")).toBe("custom");
    expect(lastReplaceQuery().get("from")).toBe("2026-04-01");
  });

  it("stops querying and warns when the range is reversed", async () => {
    renderScreen();
    await screen.findByText("3 h");
    mocks.reportsQuery.mockClear();

    fireEvent.change(screen.getByLabelText("From"), { target: { value: "2099-01-01" } });

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("start date");
    expect(mocks.reportsQuery).not.toHaveBeenCalled();
  });
});
