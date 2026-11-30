import { money } from "@fairhour/money";

import type { Timesheet, TimesheetEntry } from "../src/types";

export const entry = (overrides: Partial<TimesheetEntry> = {}): TimesheetEntry => ({
  start: "2026-03-02T08:00:00Z",
  end: "2026-03-02T09:30:00Z",
  description: "Design review",
  durationSeconds: 5400,
  amount: money(13500n, "EUR"),
  ...overrides,
});

export const timesheet = (overrides: Partial<Timesheet> = {}): Timesheet => ({
  workspace: { name: "Acme Studio" },
  client: { name: "Globex Corporation", contact: "Ada Lovelace" },
  period: { from: "2026-03-01", to: "2026-03-31" },
  locale: "en-GB",
  timeZone: "Europe/Rome",
  entries: [
    entry(),
    entry({
      start: "2026-03-03T08:30:00Z",
      end: "2026-03-03T10:30:00Z",
      description: "Implementation",
      durationSeconds: 7200,
      amount: money(18000n, "EUR"),
    }),
    entry({
      start: "2026-03-04T13:00:00Z",
      end: null,
      description: "Running entry",
      durationSeconds: 1800,
      amount: money(4500n, "EUR"),
    }),
  ],
  totals: { durationSeconds: 14400, amount: money(36000n, "EUR") },
  ...overrides,
});

export const manyEntries = (count: number): TimesheetEntry[] =>
  Array.from({ length: count }, (_value, index) =>
    entry({
      start: `2026-03-${((index % 28) + 1).toString().padStart(2, "0")}T08:00:00Z`,
      description: `Entry ${(index + 1).toString()}`,
    }),
  );
