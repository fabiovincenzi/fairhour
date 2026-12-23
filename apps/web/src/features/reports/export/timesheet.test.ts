import { money } from "@fairhour/money";
import { describe, expect, it } from "vitest";

import type { ReportFilters } from "../filters";
import {
  buildReportCsv,
  buildReportTimesheet,
  reportCsvRows,
  type ReportExportData,
  type ReportExportEntry,
} from "./timesheet";

const filters: ReportFilters = {
  period: "custom",
  from: "2026-03-01",
  to: "2026-03-31",
  groupBy: "day",
  clientId: null,
  projectId: null,
  taskId: null,
  tagIds: [],
  billable: "all",
};

const entry: ReportExportEntry = {
  id: "e1",
  projectId: "p1",
  taskId: "t1",
  description: "Design review",
  start: "2026-03-02T08:00:00Z",
  end: "2026-03-02T09:30:00Z",
  durationSeconds: 5400n,
  billable: true,
  tagNames: ["urgent", "client"],
  amount: money(13500n, "EUR"),
};

const data: ReportExportData = {
  workspace: { name: "Acme Studio" },
  client: { name: "Globex", contact: "ada@example.com" },
  filters,
  locale: "en-GB",
  timeZone: "Europe/Rome",
  currency: "EUR",
  entries: [
    entry,
    {
      ...entry,
      id: "e2",
      projectId: null,
      taskId: null,
      description: "Running entry",
      start: "2026-03-03T08:00:00Z",
      end: null,
      durationSeconds: 1800n,
      billable: false,
      tagNames: [],
      amount: money(0n, "EUR"),
    },
  ],
};

describe("reportCsvRows", () => {
  it("maps entries to the documented CSV columns with empty unassigned values", () => {
    expect(reportCsvRows(data.entries)).toEqual([
      {
        id: "e1",
        projectId: "p1",
        taskId: "t1",
        description: "Design review",
        billable: true,
        tags: ["urgent", "client"],
        start: "2026-03-02T08:00:00Z",
        end: "2026-03-02T09:30:00Z",
      },
      {
        id: "e2",
        projectId: "",
        description: "Running entry",
        billable: false,
        tags: [],
        start: "2026-03-03T08:00:00Z",
        end: null,
      },
    ]);
  });
});

describe("buildReportCsv", () => {
  it("serialises the filtered entries as RFC 4180 CSV", () => {
    expect(buildReportCsv(data)).toBe(
      "ID,Project ID,Task ID,Description,Start,End,Billable,Tags\r\n" +
        "e1,p1,t1,Design review,2026-03-02T08:00:00Z,2026-03-02T09:30:00Z,true,urgent; client\r\n" +
        "e2,,,Running entry,2026-03-03T08:00:00Z,,false,\r\n",
    );
  });
});

describe("buildReportTimesheet", () => {
  it("builds the PDF input with exact totals and branding", () => {
    const timesheet = buildReportTimesheet(data);
    expect(timesheet).toEqual({
      workspace: { name: "Acme Studio" },
      client: { name: "Globex", contact: "ada@example.com" },
      period: { from: "2026-03-01", to: "2026-03-31" },
      locale: "en-GB",
      timeZone: "Europe/Rome",
      entries: [
        {
          start: "2026-03-02T08:00:00Z",
          end: "2026-03-02T09:30:00Z",
          description: "Design review",
          durationSeconds: 5400,
          amount: { amount: 13500n, currency: "EUR" },
        },
        {
          start: "2026-03-03T08:00:00Z",
          end: null,
          description: "Running entry",
          durationSeconds: 1800,
          amount: { amount: 0n, currency: "EUR" },
        },
      ],
      totals: {
        durationSeconds: 7200,
        amount: { amount: 13500n, currency: "EUR" },
      },
    });
  });

  it("omits an empty contact and rejects durations beyond safe integers", () => {
    const withoutContact = buildReportTimesheet({
      ...data,
      client: { name: "Globex" },
      entries: [entry],
    });
    expect(withoutContact.client).toEqual({ name: "Globex" });

    expect(() =>
      buildReportTimesheet({
        ...data,
        entries: [{ ...entry, durationSeconds: BigInt(Number.MAX_SAFE_INTEGER) + 1n }],
      }),
    ).toThrow(RangeError);
  });
});
