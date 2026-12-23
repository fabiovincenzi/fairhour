import { clientCreateInput, type clientOutput } from "@fairhour/api/schemas/clients";
import { signDecimal } from "@fairhour/money";
import { decimalSchema } from "@fairhour/money/zod";
import type { z } from "zod";

export type ClientDto = z.output<typeof clientOutput>;
export type ClientFormPayload = z.input<typeof clientCreateInput>;

export type ClientKind = "business" | "individual" | "public-administration";
export type BillingMode = "hourly" | "fixed" | "day-rate";
export type RoundingKind = "none" | "step";
export type RoundingDirection = "up" | "nearest" | "down";
export type RoundingScope = "entry" | "line";
export type RateUnit = "hour" | "day";

export interface ClientRateRow {
  readonly id: string;
  readonly clientId?: string | null;
  readonly scope?: string;
  readonly unit: RateUnit;
  readonly amount: string;
  readonly currency: string;
  readonly archivedAt: string | null;
}

export interface ClientFormValues {
  readonly name: string;
  readonly legalName: string;
  readonly kind: ClientKind;
  readonly country: string;
  readonly vatId: string;
  readonly taxCode: string;
  readonly email: string;
  readonly phone: string;
  readonly addressLine1: string;
  readonly addressLine2: string;
  readonly postalCode: string;
  readonly city: string;
  readonly province: string;
  readonly pec: string;
  readonly sdiCode: string;
  readonly isWithholdingAgent: boolean;
  readonly currency: string;
  readonly billingMode: BillingMode;
  readonly fixedAmount: string;
  readonly hoursPerDay: string;
  readonly halfDayMaxHours: string;
  readonly roundingKind: RoundingKind;
  readonly roundingMinutes: string;
  readonly roundingDirection: string;
  readonly roundingScope: RoundingScope;
  readonly paymentTermsDays: string;
  readonly notes: string;
  readonly defaultRate: string;
}

export type ClientFormField = keyof ClientFormValues;

export const CLIENT_KINDS: readonly ClientKind[] = [
  "business",
  "individual",
  "public-administration",
];
export const BILLING_MODES: readonly BillingMode[] = ["hourly", "fixed", "day-rate"];
export const ROUNDING_KINDS: readonly RoundingKind[] = ["none", "step"];
export const ROUNDING_MINUTES = [6, 15, 30] as const;
export const ROUNDING_DIRECTIONS: readonly RoundingDirection[] = ["up", "nearest", "down"];
export const ROUNDING_SCOPES: readonly RoundingScope[] = ["entry", "line"];

const FORM_FIELDS = [
  "name",
  "legalName",
  "kind",
  "country",
  "vatId",
  "taxCode",
  "email",
  "phone",
  "addressLine1",
  "addressLine2",
  "postalCode",
  "city",
  "province",
  "pec",
  "sdiCode",
  "isWithholdingAgent",
  "currency",
  "billingMode",
  "fixedAmount",
  "hoursPerDay",
  "halfDayMaxHours",
  "roundingKind",
  "roundingMinutes",
  "roundingDirection",
  "roundingScope",
  "paymentTermsDays",
  "notes",
  "defaultRate",
] as const satisfies readonly ClientFormField[];

export function isClientFormField(value: string): value is ClientFormField {
  return (FORM_FIELDS as readonly string[]).includes(value);
}

export type ClientFormValidation =
  | {
      readonly ok: true;
      readonly payload: ClientFormPayload;
      readonly defaultRate: string | null;
      readonly rateUnit: RateUnit | null;
    }
  | {
      readonly ok: false;
      readonly fields: ReadonlySet<ClientFormField>;
    };

export function emptyClientFormValues(): ClientFormValues {
  return {
    name: "",
    legalName: "",
    kind: "business",
    country: "IT",
    vatId: "",
    taxCode: "",
    email: "",
    phone: "",
    addressLine1: "",
    addressLine2: "",
    postalCode: "",
    city: "",
    province: "",
    pec: "",
    sdiCode: "",
    isWithholdingAgent: false,
    currency: "EUR",
    billingMode: "hourly",
    fixedAmount: "",
    hoursPerDay: "",
    halfDayMaxHours: "",
    roundingKind: "none",
    roundingMinutes: "",
    roundingDirection: "",
    roundingScope: "entry",
    paymentTermsDays: "30",
    notes: "",
    defaultRate: "",
  };
}

export function clientToFormValues(
  client: ClientDto,
  defaultRate: string | null,
): ClientFormValues {
  return {
    name: client.name,
    legalName: client.legalName ?? "",
    kind: client.kind,
    country: client.country,
    vatId: client.vatId ?? "",
    taxCode: client.taxCode ?? "",
    email: client.email ?? "",
    phone: client.phone ?? "",
    addressLine1: client.addressLine1 ?? "",
    addressLine2: client.addressLine2 ?? "",
    postalCode: client.postalCode ?? "",
    city: client.city ?? "",
    province: client.province ?? "",
    pec: client.pec ?? "",
    sdiCode: client.sdiCode ?? "",
    isWithholdingAgent: client.isWithholdingAgent,
    currency: client.currency,
    billingMode: client.billingMode,
    fixedAmount: client.fixedAmount?.amount ?? "",
    hoursPerDay: client.hoursPerDay ?? "",
    halfDayMaxHours: client.halfDayMaxHours ?? "",
    roundingKind: client.roundingKind,
    roundingMinutes: client.roundingMinutes === null ? "" : String(client.roundingMinutes),
    roundingDirection: client.roundingDirection ?? "",
    roundingScope: client.roundingScope,
    paymentTermsDays: String(client.paymentTermsDays),
    notes: client.notes ?? "",
    defaultRate: defaultRate ?? "",
  };
}

function textOrNull(value: string): string | null {
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}

function parseRoundingMinutes(value: string): 6 | 15 | 30 | null {
  if (value === "6") return 6;
  if (value === "15") return 15;
  if (value === "30") return 30;
  return null;
}

function parseRoundingDirection(value: string): RoundingDirection | null {
  if (value === "up" || value === "nearest" || value === "down") return value;
  return null;
}

function parsePaymentTermsDays(value: string): number {
  const trimmed = value.trim();
  if (!/^\d+$/.test(trimmed)) return Number.NaN;
  return Number(trimmed);
}

export function rateUnitForBillingMode(mode: BillingMode): RateUnit | null {
  switch (mode) {
    case "hourly":
      return "hour";
    case "day-rate":
      return "day";
    case "fixed":
      return null;
  }
}

export function buildClientPayload(values: ClientFormValues): ClientFormPayload {
  const currency = values.currency.trim().toUpperCase();
  const isDayRate = values.billingMode === "day-rate";
  const isStep = values.roundingKind === "step";
  const fixedAmount =
    values.billingMode === "fixed" && values.fixedAmount.trim() !== ""
      ? { amount: values.fixedAmount.trim(), currency }
      : null;

  return {
    name: values.name.trim(),
    legalName: textOrNull(values.legalName),
    kind: values.kind,
    country: values.country.trim().toUpperCase(),
    vatId: textOrNull(values.vatId),
    taxCode: textOrNull(values.taxCode),
    email: textOrNull(values.email),
    phone: textOrNull(values.phone),
    addressLine1: textOrNull(values.addressLine1),
    addressLine2: textOrNull(values.addressLine2),
    postalCode: textOrNull(values.postalCode),
    city: textOrNull(values.city),
    province: textOrNull(values.province),
    pec: textOrNull(values.pec),
    sdiCode: textOrNull(values.sdiCode),
    isWithholdingAgent: values.isWithholdingAgent,
    currency,
    billingMode: values.billingMode,
    fixedAmount,
    hoursPerDay: isDayRate ? textOrNull(values.hoursPerDay) : null,
    halfDayMaxHours: isDayRate ? textOrNull(values.halfDayMaxHours) : null,
    roundingKind: values.roundingKind,
    roundingMinutes: isStep ? parseRoundingMinutes(values.roundingMinutes) : null,
    roundingDirection: isStep ? parseRoundingDirection(values.roundingDirection) : null,
    roundingScope: values.roundingScope,
    paymentTermsDays: parsePaymentTermsDays(values.paymentTermsDays),
    notes: textOrNull(values.notes),
  };
}

function normalizeRateAmount(values: ClientFormValues): string | null {
  if (rateUnitForBillingMode(values.billingMode) === null) return null;
  return textOrNull(values.defaultRate);
}

function isValidRateAmount(amount: string): boolean {
  const parsed = decimalSchema.safeParse(amount);
  return parsed.success && signDecimal(parsed.data) >= 0;
}

export function validateClientForm(values: ClientFormValues): ClientFormValidation {
  const payload = buildClientPayload(values);
  const parsed = clientCreateInput.safeParse(payload);
  const fields = new Set<ClientFormField>();

  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const [first] = issue.path;
      if (typeof first === "string" && isClientFormField(first)) fields.add(first);
    }
  }

  const defaultRate = normalizeRateAmount(values);
  if (defaultRate !== null && !isValidRateAmount(defaultRate)) fields.add("defaultRate");

  if (!parsed.success || fields.size > 0) return { ok: false, fields };
  return {
    ok: true,
    payload,
    defaultRate,
    rateUnit: rateUnitForBillingMode(values.billingMode),
  };
}

export function rateForClient(
  rates: readonly ClientRateRow[],
  clientId: string,
  billingMode: BillingMode,
): ClientRateRow | undefined {
  const unit = rateUnitForBillingMode(billingMode);
  if (unit === null) return undefined;
  return rates.find((rate) => rate.clientId === clientId && rate.unit === unit);
}

export function clientToCreatePayload(client: ClientDto): ClientFormPayload {
  return {
    name: client.name,
    legalName: client.legalName,
    kind: client.kind,
    country: client.country,
    vatId: client.vatId,
    taxCode: client.taxCode,
    email: client.email,
    phone: client.phone,
    addressLine1: client.addressLine1,
    addressLine2: client.addressLine2,
    postalCode: client.postalCode,
    city: client.city,
    province: client.province,
    pec: client.pec,
    sdiCode: client.sdiCode,
    isWithholdingAgent: client.isWithholdingAgent,
    currency: client.currency,
    billingMode: client.billingMode,
    fixedAmount: client.fixedAmount,
    hoursPerDay: client.hoursPerDay,
    halfDayMaxHours: client.halfDayMaxHours,
    roundingKind: client.roundingKind,
    roundingMinutes: client.roundingMinutes,
    roundingDirection: client.roundingDirection,
    roundingScope: client.roundingScope,
    paymentTermsDays: client.paymentTermsDays,
    notes: client.notes,
  };
}
