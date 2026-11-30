import { money } from "@fairhour/money";
import { describe, expect, it } from "vitest";

import { timesheet } from "../test/timesheet";
import { parseTimesheet, timesheetSchema } from "./types";

describe("timesheetSchema", () => {
  it("accepts a complete timesheet", () => {
    const input = timesheet();
    expect(parseTimesheet(input)).toEqual(input);
    expect(timesheetSchema.safeParse(input).success).toBe(true);
  });

  it("accepts a workspace logo placeholder and omits optional fields", () => {
    const data = timesheet({
      workspace: { name: "Acme Studio", logoText: "AS" },
      client: { name: "Globex Corporation" },
      entries: [],
    });
    const parsed = parseTimesheet(data);
    expect(parsed.workspace.logoText).toBe("AS");
    expect(parsed.client.contact).toBeUndefined();
    expect(parsed.entries).toEqual([]);
  });

  it("accepts a running entry and an offset start", () => {
    const data = timesheet();
    const parsed = parseTimesheet({
      ...data,
      entries: [
        {
          start: "2026-03-02T09:00:00+01:00",
          end: null,
          description: "Running",
          durationSeconds: 60,
          amount: money(100n, "EUR"),
        },
      ],
    });
    expect(parsed.entries[0]?.end).toBeNull();
  });

  it.each([
    ["an unknown time zone", { timeZone: "Mars/Olympus" }],
    ["an invalid locale", { locale: "not a locale!" }],
    ["a period that ends first", { period: { from: "2026-03-31", to: "2026-03-01" } }],
    ["a negative duration", { totals: { durationSeconds: -1, amount: money(0n, "EUR") } }],
    ["a fractional duration", { totals: { durationSeconds: 1.5, amount: money(0n, "EUR") } }],
    ["an empty workspace name", { workspace: { name: "" } }],
    ["a missing entry amount", { entries: [{ ...timesheet().entries[0], amount: undefined }] }],
  ])("rejects %s", (_name, patch) => {
    expect(timesheetSchema.safeParse({ ...timesheet(), ...patch }).success).toBe(false);
  });

  it("rejects an entry that ends before it starts", () => {
    const data = timesheet({
      entries: [
        {
          start: "2026-03-02T09:00:00Z",
          end: "2026-03-02T08:00:00Z",
          description: "Backwards",
          durationSeconds: 0,
          amount: money(0n, "EUR"),
        },
      ],
    });
    expect(timesheetSchema.safeParse(data).success).toBe(false);
  });

  it("rejects a malformed date and a money object with another shape", () => {
    expect(
      timesheetSchema.safeParse({ ...timesheet(), period: { from: "March", to: "2026-03-31" } })
        .success,
    ).toBe(false);
    expect(
      timesheetSchema.safeParse({
        ...timesheet(),
        totals: { durationSeconds: 0, amount: { amount: "1.00", currency: "EUR" } },
      }).success,
    ).toBe(false);
  });

  it("rejects input that is not an object", () => {
    expect(timesheetSchema.safeParse(null).success).toBe(false);
    expect(() => parseTimesheet("timesheet")).toThrow();
  });
});
