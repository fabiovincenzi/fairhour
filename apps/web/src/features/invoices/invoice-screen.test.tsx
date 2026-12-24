// @vitest-environment jsdom

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import en from "../../../messages/en.json";
import { InvoiceScreen } from "./invoice-screen";

const clientId = "00000000-0000-4000-8000-000000000001";
const projectId = "00000000-0000-4000-8000-000000000002";
const savedId = "00000000-0000-4000-8000-000000000003";

const mocks = vi.hoisted(() => ({
  clientsList: vi.fn<(input: unknown) => Promise<unknown>>(),
  projectsList: vi.fn<(input: unknown) => Promise<unknown>>(),
  tasksList: vi.fn<(input: unknown) => Promise<unknown>>(),
  ratesList: vi.fn<(input: unknown) => Promise<unknown>>(),
  taxProfileGet: vi.fn<(input: unknown) => Promise<unknown>>(),
  preview: vi.fn<(input: unknown) => Promise<unknown>>(),
  save: vi.fn<(input: unknown) => Promise<unknown>>(),
  clipboardWrite: vi.fn<(text: string) => Promise<void>>(),
}));

vi.mock("../../lib/trpc/client", () => {
  const query = (key: string, fn: (input: unknown) => Promise<unknown>) => ({
    queryOptions: (input: unknown, options: Record<string, unknown> = {}) => ({
      queryKey: [key, input],
      queryFn: () => fn(input),
      ...options,
    }),
  });
  const trpc = {
    clients: { list: query("clients.list", mocks.clientsList) },
    projects: { list: query("projects.list", mocks.projectsList) },
    tasks: { list: query("tasks.list", mocks.tasksList) },
    rates: { list: query("rates.list", mocks.ratesList) },
    taxProfiles: { get: query("taxProfiles.get", mocks.taxProfileGet) },
    invoices: {
      preview: query("invoices.preview", mocks.preview),
      save: {
        mutationOptions: (options: Record<string, unknown> = {}) => ({
          mutationFn: (input: unknown) => mocks.save(input),
          ...options,
        }),
      },
    },
  };
  return { useTRPC: () => trpc };
});

const previewData = {
  clientId,
  taxProfileId: "00000000-0000-4000-8000-000000000004",
  packId: "it",
  packVersion: "1.0.0",
  issueDate: "2026-04-02",
  currency: "EUR",
  draft: {
    input: {
      issueDate: "2026-04-02",
      documentKind: "invoice",
      currency: "EUR",
      lines: [
        {
          id: `p:${projectId}`,
          kind: "service",
          description: "Consulting",
          quantity: "10.00",
          unit: "hour",
          unitPrice: "100.00000000",
          treatment: { kind: "standard" },
        },
      ],
    },
    provenance: [{ lineId: `p:${projectId}`, entryIds: ["entry-1"] }],
    adjustments: [],
  },
  computation: {
    schemaVersion: 1,
    engine: { name: "@fairhour/tax-core", version: "1.0.0" },
    pack: { id: "it", version: "1.0.0" },
    parameters: { id: "it-2026", effectiveFrom: "2026-01-01" },
    issueDate: "2026-04-02",
    documentKind: "invoice",
    currency: "EUR",
    lines: [
      {
        id: `p:${projectId}`,
        description: "Consulting",
        quantity: "10.00",
        unit: "hour",
        unitPrice: "100.00000000",
        net: "1000.00",
      },
    ],
    subtotal: "1000.00",
    components: [
      { id: "it.inps-rivalsa", kind: "contribution", base: "1000.00", amount: "40.00" },
      { id: "it.vat", kind: "tax", base: "1040.00", amount: "228.80" },
      { id: "it.withholding", kind: "withholding", base: "1040.00", amount: "208.00" },
      { id: "it.stamp-duty", kind: "stamp-duty", base: "0.00", amount: "2.00" },
    ],
    vatSummary: [{ groupId: "vat-22", base: "1040.00", tax: "228.80" }],
    taxableBase: "1040.00",
    taxTotal: "228.80",
    total: "1270.80",
    withholdingTotal: "208.00",
    netPayable: "1062.80",
  },
  formatted: {
    en: {
      locale: "en",
      components: [
        {
          id: "it.inps-rivalsa",
          label: "INPS rivalsa 4%",
          amount: "€40.00",
          base: "€1,000.00",
          rate: "4%",
        },
        { id: "it.vat", label: "VAT", amount: "€228.80", base: "€1,040.00", rate: "22%" },
        {
          id: "it.withholding",
          label: "Withholding tax 20%",
          amount: "€208.00",
          base: "€1,040.00",
          rate: "20%",
        },
        { id: "it.stamp-duty", label: "Stamp duty", amount: "€2.00", base: "€0.00" },
      ],
      vatSummary: [
        {
          groupId: "vat-22",
          label: "VAT 22%",
          reference: "Presidential Decree no. 633/1972",
          base: "€1,040.00",
          tax: "€228.80",
        },
      ],
      totals: {
        subtotal: "€1,000.00",
        taxableBase: "€1,040.00",
        taxTotal: "€228.80",
        total: "€1,270.80",
        withholdingTotal: "€208.00",
        netPayable: "€1,062.80",
      },
      legalNotes: [{ id: "it.note.art15", text: "Disbursements are outside the VAT base." }],
      documentLegalNotes: [],
      warnings: [{ code: "it.warning.test", severity: "info", text: "Check the rate." }],
      disclaimer: "Figures are informational and must be verified with your accountant.",
      trace: [
        {
          step: 1,
          ruleId: "core",
          text: "Consulting: 10.00 × €100.00 = €1,000.00",
          amount: "€1,000.00",
          sources: [],
        },
        {
          step: 2,
          ruleId: "it.common.inps-rivalsa",
          ruleTitle: "INPS rivalsa",
          text: "INPS rivalsa of 4% on the fees",
          formula: "4% × €1,000.00 = €40.00",
          amount: "€40.00",
          sources: [
            {
              id: "it.inps-rivalsa",
              kind: "statute",
              title: "Law 190/2014",
              citation: "art. 1, comma 44",
              url: "https://example.org/law-190-2014",
              verification: { status: "verified", on: "2026-01-01", against: "primary-text" },
            },
          ],
        },
      ],
    },
  },
};

const savedInvoice = {
  id: savedId,
  number: "INV-2026-0001",
  numberSequence: 1,
  status: "issued",
  documentKind: "invoice",
  issueDate: "2026-04-02",
  currency: "EUR",
  computation: previewData.computation,
  formatted: previewData.formatted,
};

function renderScreen(): void {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  render(
    <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
      <QueryClientProvider client={queryClient}>
        <InvoiceScreen />
      </QueryClientProvider>
    </NextIntlClientProvider>,
  );
}

function fillDetails(currency = "EUR"): void {
  fireEvent.change(screen.getByLabelText("Issue date"), { target: { value: "2026-04-02" } });
  fireEvent.change(screen.getByLabelText("Period start"), { target: { value: "2026-03-01" } });
  fireEvent.change(screen.getByLabelText("Period end"), { target: { value: "2026-03-31" } });
  fireEvent.change(screen.getByLabelText("Client"), { target: { value: clientId } });
  expect(screen.getByRole("option", { name: `Acme (${currency})` })).toBeTruthy();
}

beforeEach(() => {
  mocks.clientsList.mockReset();
  mocks.projectsList.mockReset();
  mocks.tasksList.mockReset();
  mocks.ratesList.mockReset();
  mocks.taxProfileGet.mockReset();
  mocks.preview.mockReset();
  mocks.save.mockReset();
  mocks.clipboardWrite.mockReset();
  mocks.clipboardWrite.mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", {
    configurable: true,
    value: { writeText: mocks.clipboardWrite },
  });

  mocks.clientsList.mockResolvedValue({
    items: [
      {
        id: clientId,
        name: "Acme",
        currency: "EUR",
        fixedAmount: null,
        archivedAt: null,
      },
    ],
    nextCursor: null,
  });
  mocks.projectsList.mockResolvedValue({ items: [], nextCursor: null });
  mocks.tasksList.mockResolvedValue({ items: [], nextCursor: null });
  mocks.ratesList.mockResolvedValue([]);
  mocks.taxProfileGet.mockResolvedValue({
    id: "00000000-0000-4000-8000-000000000004",
    workspaceId: "00000000-0000-4000-8000-000000000006",
    name: "Forfettario",
    packId: "it",
    country: "IT",
    config: {
      regime: "forfettario",
      socialSecurity: { kind: "inps-gestione-separata", rivalsa: true },
    },
    isDefault: true,
  });
  mocks.preview.mockResolvedValue(previewData);
  mocks.save.mockResolvedValue(savedInvoice);
});

afterEach(cleanup);

describe("InvoiceScreen", () => {
  it("previews the computation with amounts, lines, trace sources and disclaimer", async () => {
    renderScreen();
    await screen.findByLabelText("Client");
    fillDetails();

    await waitFor(() => {
      expect(mocks.preview).toHaveBeenCalledWith({
        clientId,
        issueDate: "2026-04-02",
        period: { from: "2026-03-01", to: "2026-03-31" },
        timeZone: "UTC",
        grouping: "project",
        hoursScale: 2,
      });
    });

    const summary = await screen.findByRole("region", { name: "Amounts" });
    expect(within(summary).getByText("Taxable base")).toBeTruthy();
    expect(within(summary).getByText("€1,040.00")).toBeTruthy();
    expect(within(summary).getByText("Contributions")).toBeTruthy();
    expect(within(summary).getByText("€40.00")).toBeTruthy();
    expect(within(summary).getByText("VAT")).toBeTruthy();
    expect(within(summary).getByText("Withholding")).toBeTruthy();
    expect(within(summary).getByText("€208.00")).toBeTruthy();
    expect(within(summary).getByText("Stamp duty")).toBeTruthy();
    expect(within(summary).getAllByText("€2.00").length).toBeGreaterThan(0);
    expect(within(summary).getByText("Total")).toBeTruthy();
    expect(within(summary).getByText("€1,270.80")).toBeTruthy();
    expect(within(summary).getByText("Net payable")).toBeTruthy();
    expect(within(summary).getByText("€1,062.80")).toBeTruthy();

    fireEvent.click(within(summary).getByRole("button", { name: "Copy Total" }));
    await waitFor(() => {
      expect(mocks.clipboardWrite).toHaveBeenCalledWith("1270.80");
    });
    expect((await within(summary).findByRole("status")).textContent).toBe("Copied");

    expect(screen.getByText("Consulting")).toBeTruthy();
    expect(screen.getByText("10 h")).toBeTruthy();
    expect(screen.getByText("INPS rivalsa 4%")).toBeTruthy();

    const trace = screen.getByRole("region", { name: "Explanation trace" });
    expect(within(trace).getByText(/INPS rivalsa of 4% on the fees/)).toBeTruthy();
    expect(within(trace).getByText("4% × €1,000.00 = €40.00")).toBeTruthy();
    const link = within(trace).getByRole("link", { name: "Law 190/2014" });
    expect(link.getAttribute("href")).toBe("https://example.org/law-190-2014");
    expect(within(trace).getByText("Verified")).toBeTruthy();
    expect(screen.getByText("Disbursements are outside the VAT base.")).toBeTruthy();

    const note = screen.getByRole("note");
    expect(note.textContent).toContain(
      "Figures are informational and must be verified with your accountant.",
    );
  });

  it("asks for a manual exchange rate when the client currency differs", async () => {
    mocks.clientsList.mockResolvedValue({
      items: [
        {
          id: clientId,
          name: "Acme",
          currency: "USD",
          fixedAmount: null,
          archivedAt: null,
        },
      ],
      nextCursor: null,
    });
    mocks.ratesList.mockResolvedValue([
      {
        id: "00000000-0000-4000-8000-000000000005",
        scope: "workspace",
        clientId: null,
        projectId: null,
        taskId: null,
        currency: "EUR",
        archivedAt: null,
      },
    ]);

    renderScreen();
    await screen.findByLabelText("Client");
    fillDetails("USD");

    const rateInput = await screen.findByLabelText("1 EUR in USD");
    expect(
      screen.getByText(
        "Enter a valid exchange rate for each foreign currency to preview the invoice.",
      ),
    ).toBeTruthy();
    expect(mocks.preview).not.toHaveBeenCalled();

    fireEvent.change(rateInput, { target: { value: "1.1" } });

    await waitFor(() => {
      expect(mocks.preview).toHaveBeenCalledWith({
        clientId,
        issueDate: "2026-04-02",
        period: { from: "2026-03-01", to: "2026-03-31" },
        timeZone: "UTC",
        grouping: "project",
        hoursScale: 2,
        exchangeRates: [{ from: "EUR", rate: "1.1", date: "2026-04-02" }],
      });
    });
    expect(await screen.findByRole("region", { name: "Amounts" })).toBeTruthy();
  });

  it("saves the invoice with the same request and shows the immutable snapshot notice", async () => {
    renderScreen();
    await screen.findByLabelText("Client");
    fillDetails();

    await screen.findByRole("region", { name: "Amounts" });
    fireEvent.click(screen.getByRole("button", { name: "Save invoice" }));

    await waitFor(() => {
      expect(mocks.save).toHaveBeenCalledWith({
        clientId,
        issueDate: "2026-04-02",
        period: { from: "2026-03-01", to: "2026-03-31" },
        timeZone: "UTC",
        grouping: "project",
        hoursScale: 2,
      });
    });

    const saved = await screen.findByRole("status");
    expect(saved.textContent).toContain("Invoice INV-2026-0001");
    expect(saved.textContent).toContain("Status: Issued");
    expect(saved.textContent).toContain("stored immutably");
  });
});
