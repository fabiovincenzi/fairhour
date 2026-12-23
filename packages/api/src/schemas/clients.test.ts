import { describe, expect, it } from "vitest";

import { clientCreateInput, clientOutput, clientUpdateInput } from "./clients";

function clientInput(overrides: Record<string, unknown> = {}) {
  return {
    name: "Acme",
    legalName: null,
    kind: "business",
    country: "IT",
    vatId: null,
    taxCode: null,
    email: null,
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
    roundingKind: "none",
    roundingMinutes: null,
    roundingDirection: null,
    roundingScope: "entry",
    paymentTermsDays: 30,
    notes: null,
    ...overrides,
  };
}

describe("client API schemas", () => {
  it("accepts a valid hourly client and decodes money and decimals", () => {
    const parsed = clientCreateInput.parse(clientInput());

    expect(parsed.name).toBe("Acme");
    expect(parsed.fixedAmount).toBeNull();
    expect(parsed.hoursPerDay).toBeNull();
  });

  it("requires a fixed amount for a fixed-price client", () => {
    expect(clientCreateInput.safeParse(clientInput({ billingMode: "fixed" })).success).toBe(false);
    const parsed = clientCreateInput.parse(
      clientInput({
        billingMode: "fixed",
        fixedAmount: { amount: "1500.00", currency: "EUR" },
      }),
    );
    expect(parsed.fixedAmount?.currency).toBe("EUR");
  });

  it("requires hours per day and half-day maximum hours for a day-rate client", () => {
    expect(clientCreateInput.safeParse(clientInput({ billingMode: "day-rate" })).success).toBe(
      false,
    );
    expect(
      clientCreateInput.safeParse(clientInput({ billingMode: "day-rate", halfDayMaxHours: "4" }))
        .success,
    ).toBe(false);
    expect(
      clientCreateInput.safeParse(clientInput({ billingMode: "day-rate", hoursPerDay: "8" }))
        .success,
    ).toBe(false);
    const parsed = clientCreateInput.parse(
      clientInput({
        billingMode: "day-rate",
        hoursPerDay: "8",
        halfDayMaxHours: "4",
      }),
    );
    expect(parsed.hoursPerDay?.scale).toBe(0);
  });

  it("requires rounding minutes and direction for step rounding", () => {
    expect(clientCreateInput.safeParse(clientInput({ roundingKind: "step" })).success).toBe(false);
    expect(
      clientCreateInput.safeParse(clientInput({ roundingKind: "step", roundingDirection: "up" }))
        .success,
    ).toBe(false);
    expect(
      clientCreateInput.safeParse(clientInput({ roundingKind: "step", roundingMinutes: 15 }))
        .success,
    ).toBe(false);
    const parsed = clientCreateInput.parse(
      clientInput({ roundingKind: "step", roundingMinutes: 15, roundingDirection: "nearest" }),
    );
    expect(parsed.roundingDirection).toBe("nearest");
  });

  it("rejects invalid fields and unknown keys", () => {
    expect(clientCreateInput.safeParse(clientInput({ country: "it" })).success).toBe(false);
    expect(clientCreateInput.safeParse(clientInput({ currency: "eur" })).success).toBe(false);
    expect(clientCreateInput.safeParse(clientInput({ paymentTermsDays: -1 })).success).toBe(false);
    expect(clientCreateInput.safeParse({ ...clientInput(), extra: true }).success).toBe(false);
  });

  it("validates partial updates and outputs", () => {
    const id = "11111111-1111-4111-8111-111111111111";
    expect(clientUpdateInput.parse({ id, name: "Renamed" })).toEqual({
      id,
      name: "Renamed",
    });
    expect(clientUpdateInput.safeParse({ id, name: "" }).success).toBe(false);
    expect(clientUpdateInput.safeParse({ id: "not-a-uuid" }).success).toBe(false);

    const output = clientOutput.parse({
      ...clientInput(),
      id,
      workspaceId: "22222222-2222-4222-8222-222222222222",
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
      createdBy: null,
      updatedBy: null,
      archivedAt: null,
      archivedBy: null,
    });
    expect(output.id).toBe(id);
    expect(output.fixedAmount).toBeNull();
  });
});
