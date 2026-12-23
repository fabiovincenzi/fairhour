import { describe, expect, it } from "vitest";

import {
  buildClientPayload,
  clientToCreatePayload,
  clientToFormValues,
  emptyClientFormValues,
  rateForClient,
  rateUnitForBillingMode,
  validateClientForm,
  type ClientDto,
  type ClientFormValues,
} from "./client-form-model";

function validValues(overrides: Partial<ClientFormValues> = {}): ClientFormValues {
  return {
    ...emptyClientFormValues(),
    name: "Acme",
    ...overrides,
  };
}

const client: ClientDto = {
  id: "11111111-1111-4111-8111-111111111111",
  workspaceId: "22222222-2222-4222-8222-222222222222",
  name: "Acme",
  legalName: "Acme S.r.l.",
  kind: "business",
  country: "IT",
  vatId: "IT12345678901",
  taxCode: null,
  email: "billing@acme.example",
  phone: null,
  addressLine1: null,
  addressLine2: null,
  postalCode: null,
  city: null,
  province: null,
  pec: null,
  sdiCode: null,
  isWithholdingAgent: false,
  currency: "EUR",
  billingMode: "hourly",
  fixedAmount: null,
  hoursPerDay: null,
  halfDayMaxHours: null,
  roundingKind: "step",
  roundingMinutes: 15,
  roundingDirection: "up",
  roundingScope: "entry",
  paymentTermsDays: 30,
  notes: null,
  archivedAt: null,
  archivedBy: null,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
  createdBy: null,
  updatedBy: null,
};

describe("client form helpers", () => {
  it("builds the API payload and clears fields that do not apply", () => {
    const payload = buildClientPayload(
      validValues({
        name: "  Acme  ",
        legalName: "  ",
        country: "it",
        currency: "usd",
        fixedAmount: "100.00",
        hoursPerDay: "8",
        roundingMinutes: "15",
        roundingDirection: "up",
      }),
    );

    expect(payload).toMatchObject({
      name: "Acme",
      legalName: null,
      country: "IT",
      currency: "USD",
      billingMode: "hourly",
      fixedAmount: null,
      hoursPerDay: null,
      halfDayMaxHours: null,
      roundingKind: "none",
      roundingMinutes: null,
      roundingDirection: null,
      paymentTermsDays: 30,
    });
  });

  it("includes the fixed amount and day-rate hours only for their modes", () => {
    const fixed = buildClientPayload(
      validValues({ billingMode: "fixed", fixedAmount: " 1500.00 ", currency: "EUR" }),
    );
    expect(fixed.fixedAmount).toEqual({ amount: "1500.00", currency: "EUR" });

    const dayRate = buildClientPayload(
      validValues({
        billingMode: "day-rate",
        hoursPerDay: "8",
        halfDayMaxHours: "4",
        roundingKind: "step",
        roundingMinutes: "30",
        roundingDirection: "nearest",
      }),
    );
    expect(dayRate).toMatchObject({
      billingMode: "day-rate",
      hoursPerDay: "8",
      halfDayMaxHours: "4",
      roundingKind: "step",
      roundingMinutes: 30,
      roundingDirection: "nearest",
    });
  });

  it("validates with the API schema and reports the offending fields", () => {
    expect(validateClientForm(validValues())).toMatchObject({
      ok: true,
      defaultRate: null,
      rateUnit: "hour",
    });

    const missingFixed = validateClientForm(validValues({ billingMode: "fixed" }));
    expect(missingFixed.ok).toBe(false);
    if (!missingFixed.ok) expect(missingFixed.fields.has("fixedAmount")).toBe(true);

    const missingDayRate = validateClientForm(validValues({ billingMode: "day-rate" }));
    expect(missingDayRate.ok).toBe(false);
    if (!missingDayRate.ok) {
      expect(missingDayRate.fields.has("hoursPerDay")).toBe(true);
      expect(missingDayRate.fields.has("halfDayMaxHours")).toBe(true);
    }

    const missingRounding = validateClientForm(validValues({ roundingKind: "step" }));
    expect(missingRounding.ok).toBe(false);
    if (!missingRounding.ok) {
      expect(missingRounding.fields.has("roundingMinutes")).toBe(true);
      expect(missingRounding.fields.has("roundingDirection")).toBe(true);
    }

    const invalidTerms = validateClientForm(validValues({ paymentTermsDays: "-1" }));
    expect(invalidTerms.ok).toBe(false);
    if (!invalidTerms.ok) expect(invalidTerms.fields.has("paymentTermsDays")).toBe(true);

    const invalidCountry = validateClientForm(validValues({ country: "ITA" }));
    expect(invalidCountry.ok).toBe(false);
    if (!invalidCountry.ok) expect(invalidCountry.fields.has("country")).toBe(true);
  });

  it("validates the default rate amount and ignores it for fixed-price clients", () => {
    const validRate = validateClientForm(validValues({ defaultRate: "75.50" }));
    expect(validRate).toMatchObject({ ok: true, defaultRate: "75.50", rateUnit: "hour" });

    const negativeRate = validateClientForm(validValues({ defaultRate: "-1" }));
    expect(negativeRate.ok).toBe(false);
    if (!negativeRate.ok) expect(negativeRate.fields.has("defaultRate")).toBe(true);

    const invalidRate = validateClientForm(validValues({ defaultRate: "not a rate" }));
    expect(invalidRate.ok).toBe(false);
    if (!invalidRate.ok) expect(invalidRate.fields.has("defaultRate")).toBe(true);

    const fixed = validateClientForm(
      validValues({ billingMode: "fixed", fixedAmount: "100.00", defaultRate: "not a rate" }),
    );
    expect(fixed).toMatchObject({ ok: true, defaultRate: null, rateUnit: null });
  });

  it("maps a client and rate between the API shape and the form", () => {
    const values = clientToFormValues(client, "75.50");
    expect(values).toMatchObject({
      name: "Acme",
      legalName: "Acme S.r.l.",
      country: "IT",
      currency: "EUR",
      roundingMinutes: "15",
      roundingDirection: "up",
      defaultRate: "75.50",
      taxCode: "",
    });

    expect(clientToCreatePayload(client)).toMatchObject({
      name: "Acme",
      legalName: "Acme S.r.l.",
      roundingMinutes: 15,
      fixedAmount: null,
    });
  });

  it("selects the rate unit for the billing mode and finds the client rate", () => {
    expect(rateUnitForBillingMode("hourly")).toBe("hour");
    expect(rateUnitForBillingMode("day-rate")).toBe("day");
    expect(rateUnitForBillingMode("fixed")).toBeNull();

    const rates = [
      {
        id: "rate-hour",
        clientId: client.id,
        unit: "hour" as const,
        amount: "75.50",
        currency: "EUR",
        archivedAt: null,
      },
    ];
    expect(rateForClient(rates, client.id, "hourly")?.id).toBe("rate-hour");
    expect(rateForClient(rates, client.id, "day-rate")).toBeUndefined();
    expect(rateForClient(rates, client.id, "fixed")).toBeUndefined();
  });
});
