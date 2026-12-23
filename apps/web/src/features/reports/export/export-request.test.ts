import { describe, expect, it } from "vitest";

import type { ReportFilters } from "../filters";
import {
  parseReportExportRequest,
  reportExportFileName,
  reportExportHref,
  REPORT_EXPORT_PATH,
} from "./export-request";

const clientId = "00000000-0000-4000-8000-000000000001";
const projectId = "00000000-0000-4000-8000-000000000002";
const taskId = "00000000-0000-4000-8000-000000000003";
const tagId = "00000000-0000-4000-8000-000000000004";

const filters: ReportFilters = {
  period: "custom",
  from: "2026-03-01",
  to: "2026-03-31",
  groupBy: "project",
  clientId,
  projectId,
  taskId,
  tagIds: [tagId],
  billable: "billable",
};

describe("parseReportExportRequest", () => {
  it("parses the format, locale and report filters from the URL", () => {
    const params = new URLSearchParams({
      format: "pdf",
      locale: "it-IT",
      period: "custom",
      from: "2026-03-01",
      to: "2026-03-31",
      groupBy: "client",
      clientId,
      billable: "true",
    });
    params.append("tag", tagId);

    expect(parseReportExportRequest(params, "2026-12-23")).toEqual({
      format: "pdf",
      locale: "it-IT",
      filters: {
        period: "custom",
        from: "2026-03-01",
        to: "2026-03-31",
        groupBy: "client",
        clientId,
        projectId: null,
        taskId: null,
        tagIds: [tagId],
        billable: "billable",
      },
    });
  });

  it("accepts csv without a locale and rejects unknown formats or locales", () => {
    const parsed = parseReportExportRequest(
      new URLSearchParams({ format: "csv", from: "2026-03-01", to: "2026-03-31" }),
      "2026-12-23",
    );
    expect(parsed.format).toBe("csv");
    expect(parsed.locale).toBeNull();

    expect(() =>
      parseReportExportRequest(new URLSearchParams({ format: "xml" }), "2026-12-23"),
    ).toThrow();
    expect(() =>
      parseReportExportRequest(
        new URLSearchParams({ format: "pdf", locale: "not a locale!" }),
        "2026-12-23",
      ),
    ).toThrow();
  });
});

describe("reportExportHref", () => {
  it("carries every active filter into the download URL", () => {
    const href = reportExportHref("pdf", filters, "it");
    expect(href.startsWith(`${REPORT_EXPORT_PATH}?`)).toBe(true);
    const params = new URLSearchParams(href.split("?", 2)[1]);
    expect(params.get("format")).toBe("pdf");
    expect(params.get("locale")).toBe("it");
    expect(params.get("from")).toBe("2026-03-01");
    expect(params.get("to")).toBe("2026-03-31");
    expect(params.get("groupBy")).toBe("project");
    expect(params.get("clientId")).toBe(clientId);
    expect(params.get("projectId")).toBe(projectId);
    expect(params.get("taskId")).toBe(taskId);
    expect(params.getAll("tag")).toEqual([tagId]);
    expect(params.get("billable")).toBe("true");

    const parsed = parseReportExportRequest(params, "2026-12-23");
    expect(parsed.filters).toEqual(filters);
  });
});

describe("reportExportFileName", () => {
  it("names pdf and csv downloads for the report period", () => {
    expect(reportExportFileName("pdf", filters)).toBe("timesheet-2026-03-01-2026-03-31.pdf");
    expect(reportExportFileName("csv", filters)).toBe("report-2026-03-01-2026-03-31.csv");
  });
});
