import { describe, expect, it } from "vitest";

import {
  buildPreviewInput,
  componentTotalAmount,
  componentTotalText,
  defaultInvoiceForm,
  foreignCurrenciesFor,
  isFormReady,
  isKnownUnit,
  monthRange,
  prepareExchangeRates,
  readComputation,
  readDraftLines,
  readFormatted,
} from "./model";

const client = {
  id: "client-1",
  currency: "EUR",
  fixedAmount: null,
};

const formatted = {
  locale: "en",
  components: [
    {
      id: "it.inps-rivalsa",
      label: "INPS rivalsa 4%",
      amount: "€40.00",
      base: "€1,000.00",
      rate: "4%",
    },
  ],
  vatSummary: [{ groupId: "n2.2", label: "N2.2", base: "€1,000.00", tax: "€0.00" }],
  totals: {
    subtotal: "€1,000.00",
    taxableBase: "€1,040.00",
    taxTotal: "€0.00",
    total: "€1,040.00",
    withholdingTotal: "€0.00",
    netPayable: "€1,040.00",
  },
  legalNotes: [{ id: "it.note.art15", text: "Note" }],
  warnings: [],
  disclaimer: "Information only.",
  trace: [
    {
      step: 1,
      ruleId: "it.common.inps-rivalsa",
      ruleTitle: "INPS rivalsa",
      text: "INPS rivalsa of 4% on the fees",
      formula: "4% × €1,000.00 = €40.00",
      amount: "€40.00",
      sources: [
        {
          id: "it.inps",
          kind: "statute",
          title: "Law 190/2014",
          citation: "art. 1",
          url: "https://example.org/law",
          verification: { status: "verified", on: "2026-01-01", against: "primary-text" },
        },
      ],
    },
  ],
};

describe("invoice model", () => {
  it("builds the default form for the current month and validates it", () => {
    expect(monthRange("2026-02-14")).toEqual({ from: "2026-02-01", to: "2026-02-28" });
    expect(monthRange("2026-12-31")).toEqual({ from: "2026-12-01", to: "2026-12-31" });
    const form = defaultInvoiceForm("2026-04-02");
    expect(form).toEqual({
      clientId: "",
      issueDate: "2026-04-02",
      periodFrom: "2026-04-01",
      periodTo: "2026-04-30",
    });
    expect(isFormReady(form)).toBe(false);
    expect(isFormReady({ ...form, clientId: "client-1" })).toBe(true);
    expect(isFormReady({ ...form, clientId: "client-1", periodFrom: "2026-05-01" })).toBe(false);
  });

  it("finds only the foreign currencies relevant to the selected client", () => {
    const currencies = foreignCurrenciesFor({
      client: { ...client, fixedAmount: { currency: "GBP" } },
      projects: [
        { id: "project-1", clientId: "client-1", fixedAmount: { currency: "CHF" } },
        { id: "project-2", clientId: "client-2", fixedAmount: { currency: "JPY" } },
      ],
      tasks: [
        { id: "task-1", projectId: "project-1" },
        { id: "task-2", projectId: "project-2" },
      ],
      rates: [
        {
          scope: "workspace",
          clientId: null,
          projectId: null,
          taskId: null,
          currency: "USD",
          archivedAt: null,
        },
        {
          scope: "workspace",
          clientId: null,
          projectId: null,
          taskId: null,
          currency: "EUR",
          archivedAt: null,
        },
        {
          scope: "client",
          clientId: "client-1",
          projectId: null,
          taskId: null,
          currency: "SEK",
          archivedAt: null,
        },
        {
          scope: "client",
          clientId: "client-2",
          projectId: null,
          taskId: null,
          currency: "PLN",
          archivedAt: null,
        },
        {
          scope: "project",
          clientId: null,
          projectId: "project-1",
          taskId: null,
          currency: "NOK",
          archivedAt: null,
        },
        {
          scope: "task",
          clientId: null,
          projectId: null,
          taskId: "task-1",
          currency: "DKK",
          archivedAt: null,
        },
        {
          scope: "task",
          clientId: null,
          projectId: null,
          taskId: "task-2",
          currency: "CAD",
          archivedAt: null,
        },
        {
          scope: "workspace",
          clientId: null,
          projectId: null,
          taskId: null,
          currency: "AUD",
          archivedAt: "2026-01-01T00:00:00.000Z",
        },
      ],
    });
    expect(currencies).toEqual(["CHF", "DKK", "GBP", "NOK", "SEK", "USD"]);
  });

  it("validates manual exchange rates and omits empty sources", () => {
    const values = {
      USD: { rate: " 0.92 ", date: "2026-04-01", source: " ECB " },
      GBP: { rate: "1.17", date: "2026-04-01", source: "" },
    };
    const valid = prepareExchangeRates(["USD", "GBP"], values, "2026-04-02");
    expect(valid).toEqual({
      ok: true,
      invalid: new Set(),
      exchangeRates: [
        { from: "USD", rate: "0.92", date: "2026-04-01", source: "ECB" },
        { from: "GBP", rate: "1.17", date: "2026-04-01" },
      ],
    });

    expect(
      prepareExchangeRates(
        ["USD"],
        { USD: { rate: "", date: "2026-04-01", source: "" } },
        "2026-04-02",
      ),
    ).toEqual({ ok: false, invalid: new Set(["USD"]) });
    expect(
      prepareExchangeRates(
        ["USD"],
        { USD: { rate: "0", date: "2026-04-01", source: "" } },
        "2026-04-02",
      ),
    ).toEqual({ ok: false, invalid: new Set(["USD"]) });
    expect(
      prepareExchangeRates(
        ["USD"],
        { USD: { rate: "1.1", date: "not-a-date", source: "" } },
        "2026-04-02",
      ),
    ).toEqual({ ok: false, invalid: new Set(["USD"]) });
    expect(
      prepareExchangeRates(
        ["USD"],
        { USD: { rate: "1.1", date: "2026-04-01", source: "" } },
        "2026-04-02",
      ),
    ).toEqual({
      ok: true,
      invalid: new Set(),
      exchangeRates: [{ from: "USD", rate: "1.1", date: "2026-04-01" }],
    });
  });

  it("builds a preview request with exchange rates only when they are needed", () => {
    const form = {
      clientId: "client-1",
      issueDate: "2026-04-02",
      periodFrom: "2026-03-01",
      periodTo: "2026-03-31",
    };
    expect(buildPreviewInput(form, "Europe/Rome", [])).toEqual({
      clientId: "client-1",
      issueDate: "2026-04-02",
      period: { from: "2026-03-01", to: "2026-03-31" },
      timeZone: "Europe/Rome",
      grouping: "project",
      hoursScale: 2,
    });
    const rates = [{ from: "USD", rate: "0.92", date: "2026-04-01" }];
    expect(buildPreviewInput(form, "Europe/Rome", rates)).toMatchObject({
      exchangeRates: rates,
    });
  });

  it("reads the localized formatted computation with fallbacks", () => {
    expect(readFormatted({ en: formatted }, "en")).toMatchObject({
      locale: "en",
      disclaimer: "Information only.",
      trace: [{ step: 1, ruleId: "it.common.inps-rivalsa" }],
    });
    expect(readFormatted({ en: formatted }, "it-IT")?.locale).toBe("en");
    expect(readFormatted({ en: { invalid: true } }, "en")).toBeNull();
    expect(readFormatted(undefined, "en")).toBeNull();

    const older = { ...formatted };
    delete (older as { trace?: unknown }).trace;
    expect(readFormatted({ en: older }, "en")?.trace).toEqual([]);
  });

  it("reads draft lines and computation values and sums component kinds", () => {
    expect(
      readDraftLines({
        lines: [
          {
            id: "p:project-1",
            kind: "service",
            description: "Consulting",
            quantity: "10.00",
            unit: "hour",
            unitPrice: "100.00000000",
            treatment: { kind: "standard" },
          },
        ],
      }),
    ).toEqual([
      {
        id: "p:project-1",
        kind: "service",
        description: "Consulting",
        quantity: "10.00",
        unit: "hour",
        unitPrice: "100.00000000",
        treatment: { kind: "standard" },
      },
    ]);
    expect(readDraftLines(undefined)).toEqual([]);

    const computation = readComputation({
      currency: "EUR",
      lines: [
        {
          id: "p:project-1",
          description: "Consulting",
          quantity: "10.00",
          unit: "hour",
          unitPrice: "100.00000000",
          net: "1000.00",
        },
      ],
      components: [
        { id: "it.inps-rivalsa", kind: "contribution", base: "1000.00", amount: "40.00" },
        { id: "it.cassa", kind: "surcharge", base: "1000.00", amount: "2.00" },
        { id: "it.stamp-duty", kind: "stamp-duty", base: "0.00", amount: "2.00" },
        { id: "it.vat", kind: "tax", base: "1040.00", amount: "228.80" },
      ],
      vatSummary: [{ groupId: "vat-22", base: "1040.00", tax: "228.80" }],
      subtotal: "1000.00",
      taxableBase: "1040.00",
      taxTotal: "228.80",
      total: "1270.80",
      withholdingTotal: "208.00",
      netPayable: "1062.80",
    });
    expect(computation).not.toBeNull();
    if (computation === null) throw new Error("expected computation");
    expect(componentTotalAmount(computation, ["contribution", "surcharge"])).toBe("42.00");
    expect(componentTotalAmount(computation, ["stamp-duty"])).toBe("2.00");
    expect(componentTotalAmount(computation, ["contributions"])).toBe("0.00");
    expect(componentTotalText(computation, ["contribution", "surcharge"], "en")).toContain("42.00");
    expect(componentTotalText(computation, ["stamp-duty"], "en")).toContain("2.00");
    expect(componentTotalText(computation, ["contributions"], "en")).toContain("0.00");
    expect(readComputation(undefined)).toBeNull();
    expect(isKnownUnit("hour")).toBe(true);
    expect(isKnownUnit("unknown")).toBe(false);
  });
});
