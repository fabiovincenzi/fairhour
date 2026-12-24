import {
  assertCurrencyCode,
  formatMoney,
  parseMoney,
  signDecimal,
  sum,
  toDecimalString,
  zero,
  type Money,
} from "@fairhour/money";
import { currencyCodeSchema, decimalSchema } from "@fairhour/money/zod";
import { z } from "zod";

import { addDays, parseDate } from "../entries/time";

export interface InvoiceFormState {
  readonly clientId: string;
  readonly issueDate: string;
  readonly periodFrom: string;
  readonly periodTo: string;
}

export interface ExchangeRateInputState {
  readonly rate: string;
  readonly date: string;
  readonly source: string;
}

export type ExchangeRateValues = Readonly<Record<string, ExchangeRateInputState>>;

export interface ExchangeRatePayload {
  readonly from: string;
  readonly rate: string;
  readonly date: string;
  readonly source?: string;
}

export type ExchangeRatesResult =
  | {
      readonly ok: true;
      readonly exchangeRates: readonly ExchangeRatePayload[];
      readonly invalid: ReadonlySet<string>;
    }
  | { readonly ok: false; readonly invalid: ReadonlySet<string> };

export interface CurrencyClient {
  readonly id: string;
  readonly currency: string;
  readonly fixedAmount: { readonly currency: string } | null;
}

export interface CurrencyProject {
  readonly id: string;
  readonly clientId: string;
  readonly fixedAmount: { readonly currency: string } | null;
}

export interface CurrencyTask {
  readonly id: string;
  readonly projectId: string;
}

export interface CurrencyRate {
  readonly scope: string;
  readonly clientId?: string | null | undefined;
  readonly projectId?: string | null | undefined;
  readonly taskId?: string | null | undefined;
  readonly currency: string;
  readonly archivedAt: string | null;
}

const decimalString = z.string().regex(/^-?(0|[1-9]\d*)(\.\d+)?$/);

export const traceSourceSchema = z.object({
  id: z.string(),
  kind: z.string(),
  title: z.string(),
  citation: z.string(),
  url: z.string().optional(),
  verification: z.union([
    z.object({
      status: z.literal("verified"),
      on: z.string(),
      against: z.string(),
    }),
    z.object({ status: z.literal("to-be-verified"), reason: z.string() }),
  ]),
  note: z.string().optional(),
});

export const traceStepSchema = z.object({
  step: z.number(),
  ruleId: z.string(),
  ruleTitle: z.string().optional(),
  text: z.string(),
  formula: z.string().optional(),
  amount: z.string().optional(),
  sources: z.array(traceSourceSchema),
});

export const formattedInvoiceSchema = z.object({
  locale: z.string(),
  components: z.array(
    z.object({
      id: z.string(),
      label: z.string(),
      amount: z.string(),
      base: z.string(),
      rate: z.string().optional(),
    }),
  ),
  vatSummary: z.array(
    z.object({
      groupId: z.string(),
      label: z.string(),
      reference: z.string().optional(),
      base: z.string(),
      tax: z.string(),
    }),
  ),
  totals: z.object({
    subtotal: z.string(),
    taxableBase: z.string(),
    taxTotal: z.string(),
    total: z.string(),
    withholdingTotal: z.string(),
    netPayable: z.string(),
  }),
  legalNotes: z.array(z.object({ id: z.string(), text: z.string() })),
  documentLegalNotes: z.array(z.object({ id: z.string(), text: z.string() })).default([]),
  warnings: z.array(
    z.object({
      code: z.string(),
      severity: z.string(),
      text: z.string(),
    }),
  ),
  disclaimer: z.string(),
  trace: z.array(traceStepSchema).default([]),
});

export const draftLineSchema = z.object({
  id: z.string(),
  kind: z.string(),
  description: z.string(),
  quantity: decimalString,
  unit: z.string(),
  unitPrice: decimalString,
  treatment: z.object({ kind: z.string() }).optional(),
});

const draftInputSchema = z.object({ lines: z.array(draftLineSchema) });

export const computationViewSchema = z.object({
  currency: currencyCodeSchema,
  lines: z.array(
    z.object({
      id: z.string(),
      description: z.string(),
      quantity: decimalString,
      unit: z.string(),
      unitPrice: decimalString,
      net: decimalString,
    }),
  ),
  components: z.array(
    z.object({
      id: z.string(),
      kind: z.string(),
      base: decimalString,
      amount: decimalString,
    }),
  ),
  vatSummary: z.array(
    z.object({
      groupId: z.string(),
      base: decimalString,
      tax: decimalString,
    }),
  ),
  subtotal: decimalString,
  taxableBase: decimalString,
  taxTotal: decimalString,
  total: decimalString,
  withholdingTotal: decimalString,
  netPayable: decimalString,
});

export type TraceSource = z.infer<typeof traceSourceSchema>;
export type FormattedInvoice = z.infer<typeof formattedInvoiceSchema>;
export type DraftLine = z.infer<typeof draftLineSchema>;
export type ComputationView = z.infer<typeof computationViewSchema>;

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

/** The current calendar month of `today` (a local `YYYY-MM-DD` date). */
export function monthRange(today: string): { readonly from: string; readonly to: string } {
  const parts = parseDate(today);
  if (parts === null) throw new RangeError(`Invalid date: ${today}`);
  const nextYear = parts.month === 12 ? parts.year + 1 : parts.year;
  const nextMonth = parts.month === 12 ? 1 : parts.month + 1;
  const lastDay = addDays(`${String(nextYear).padStart(4, "0")}-${pad(nextMonth)}-01`, -1);
  return { from: `${String(parts.year).padStart(4, "0")}-${pad(parts.month)}-01`, to: lastDay };
}

/** The default invoice form: no client, today's issue date and the current month. */
export function defaultInvoiceForm(today: string): InvoiceFormState {
  const range = monthRange(today);
  return {
    clientId: "",
    issueDate: today,
    periodFrom: range.from,
    periodTo: range.to,
  };
}

/** Whether the details needed to preview an invoice are present and well-formed. */
export function isFormReady(form: InvoiceFormState): boolean {
  return (
    form.clientId !== "" &&
    parseDate(form.issueDate) !== null &&
    parseDate(form.periodFrom) !== null &&
    parseDate(form.periodTo) !== null &&
    form.periodFrom <= form.periodTo
  );
}

/** The currencies used by the selected client that differ from its invoice currency. */
export function foreignCurrenciesFor(input: {
  readonly client: CurrencyClient;
  readonly projects: readonly CurrencyProject[];
  readonly tasks: readonly CurrencyTask[];
  readonly rates: readonly CurrencyRate[];
}): readonly string[] {
  const { client, projects, tasks, rates } = input;
  const ownProjects = projects.filter((project) => project.clientId === client.id);
  const projectIds = new Set(ownProjects.map((project) => project.id));
  const taskIds = new Set(
    tasks.filter((task) => projectIds.has(task.projectId)).map((task) => task.id),
  );
  const currencies = new Set<string>();

  const add = (currency: string): void => {
    if (currency !== "" && currency !== client.currency) currencies.add(currency);
  };

  add(client.fixedAmount?.currency ?? "");
  for (const project of ownProjects) add(project.fixedAmount?.currency ?? "");
  for (const rate of rates) {
    if (rate.archivedAt !== null) continue;
    const applies =
      rate.scope === "workspace" ||
      (rate.scope === "client" && rate.clientId === client.id) ||
      (rate.scope === "project" && rate.projectId != null && projectIds.has(rate.projectId)) ||
      (rate.scope === "task" && rate.taskId != null && taskIds.has(rate.taskId));
    if (applies) add(rate.currency);
  }

  return [...currencies].sort((left, right) => left.localeCompare(right));
}

/** Validate the manual exchange rates entered for the foreign currencies and build API records. */
export function prepareExchangeRates(
  currencies: readonly string[],
  values: ExchangeRateValues,
  issueDate: string,
): ExchangeRatesResult {
  const invalid = new Set<string>();
  const exchangeRates: ExchangeRatePayload[] = [];

  for (const currency of currencies) {
    const entry = values[currency] ?? { rate: "", date: issueDate, source: "" };
    const rateText = entry.rate.trim();
    const parsed = decimalSchema.safeParse(rateText);
    const rateValid = parsed.success && signDecimal(parsed.data) > 0;
    const dateText = entry.date.trim();
    const dateValid = parseDate(dateText) !== null;
    const sourceText = entry.source.trim();
    if (!rateValid || !dateValid || sourceText.length > 200) {
      invalid.add(currency);
      continue;
    }
    exchangeRates.push({
      from: currency,
      rate: rateText,
      date: dateText,
      ...(sourceText === "" ? {} : { source: sourceText }),
    });
  }

  if (invalid.size > 0) return { ok: false, invalid };
  return { ok: true, exchangeRates, invalid };
}

export interface PreviewRequestInput {
  readonly clientId: string;
  readonly issueDate: string;
  readonly period: { readonly from: string; readonly to: string };
  readonly timeZone: string;
  readonly grouping: "project";
  readonly hoursScale: 2;
  readonly exchangeRates?: ExchangeRatePayload[];
}

/** Build the `invoices.preview` request from the form, the user's time zone and exchange rates. */
export function buildPreviewInput(
  form: InvoiceFormState,
  timeZone: string,
  exchangeRates: readonly ExchangeRatePayload[],
): PreviewRequestInput {
  return {
    clientId: form.clientId,
    issueDate: form.issueDate,
    period: { from: form.periodFrom, to: form.periodTo },
    timeZone,
    grouping: "project",
    hoursScale: 2,
    ...(exchangeRates.length === 0 ? {} : { exchangeRates: [...exchangeRates] }),
  };
}

/** Pick the formatted computation for `locale`, falling back to English and then any catalog. */
export function readFormatted(
  formatted: Readonly<Record<string, unknown>> | undefined,
  locale: string,
): FormattedInvoice | null {
  if (formatted === undefined) return null;
  const language = locale.split("-")[0] ?? locale;
  const candidates = [
    formatted[locale],
    formatted[language],
    formatted.en,
    ...Object.values(formatted),
  ];
  for (const candidate of candidates) {
    if (candidate === undefined) continue;
    const parsed = formattedInvoiceSchema.safeParse(candidate);
    if (parsed.success) return parsed.data;
  }
  return null;
}

/** Read the draft lines from the preview's `draft.input` record. */
export function readDraftLines(
  draftInput: Readonly<Record<string, unknown>> | undefined,
): readonly DraftLine[] {
  if (draftInput === undefined) return [];
  const parsed = draftInputSchema.safeParse(draftInput);
  return parsed.success ? parsed.data.lines : [];
}

/** Read the parts of the computation the screen displays. */
export function readComputation(
  computation: Readonly<Record<string, unknown>> | undefined,
): ComputationView | null {
  if (computation === undefined) return null;
  const parsed = computationViewSchema.safeParse(computation);
  return parsed.success ? parsed.data : null;
}

/** The total of components of the given kinds as a plain decimal string. */
export function componentTotalAmount(
  computation: ComputationView,
  kinds: readonly string[],
): string {
  const currency = assertCurrencyCode(computation.currency);
  const amounts: Money[] = computation.components
    .filter((component) => kinds.includes(component.kind))
    .map((component) => parseMoney(component.amount, currency));
  const total = amounts.length === 0 ? zero(currency) : sum(amounts, currency);
  return toDecimalString(total);
}

/** Format the total of components of the given kinds in the invoice currency. */
export function componentTotalText(
  computation: ComputationView,
  kinds: readonly string[],
  locale: string,
): string {
  const currency = assertCurrencyCode(computation.currency);
  const amounts: Money[] = computation.components
    .filter((component) => kinds.includes(component.kind))
    .map((component) => parseMoney(component.amount, currency));
  const total = amounts.length === 0 ? zero(currency) : sum(amounts, currency);
  return formatMoney(total, locale);
}

/** Whether a line unit has a localized label under `invoices.units`. */
export function isKnownUnit(unit: string): unit is "hour" | "day" | "km" | "item" | "lump-sum" {
  return (
    unit === "hour" || unit === "day" || unit === "km" || unit === "item" || unit === "lump-sum"
  );
}
