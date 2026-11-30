import { describe, expect, it } from "vitest";

import { manyEntries, timesheet } from "../test/timesheet";
import { PAGE_HEIGHT, PAGE_WIDTH, buildTimesheetDocument } from "./document";
import type { TimesheetDocument } from "./document";
import { renderDocument } from "./pdf";

function ascii(bytes: Uint8Array): string {
  let result = "";
  for (const byte of bytes) result += String.fromCharCode(byte);
  return result;
}

describe("renderDocument", () => {
  it("writes a valid PDF file with a catalog, pages and the base-14 fonts", () => {
    const pdf = ascii(renderDocument(buildTimesheetDocument(timesheet())));
    expect(pdf.startsWith("%PDF-1.4\n")).toBe(true);
    expect(pdf.endsWith("%%EOF\n")).toBe(true);
    expect(pdf).toContain("/Type /Catalog");
    expect(pdf).toContain("/Type /Pages");
    expect(pdf).toContain("/Type /Page ");
    expect(pdf).toContain("/BaseFont /Helvetica ");
    expect(pdf).toContain("/BaseFont /Helvetica-Bold ");
    expect(pdf).toContain("/Encoding /WinAnsiEncoding");
    expect(pdf).toContain("startxref");
  });

  it("points the cross-reference offsets at their objects", () => {
    const pdf = ascii(renderDocument(buildTimesheetDocument(timesheet())));
    const startxref = Number(/startxref\n(\d+)\n%%EOF\n$/.exec(pdf)?.[1]);
    expect(pdf.slice(startxref, startxref + 5)).toBe("xref\n");
    const header = /^xref\n0 (\d+)\n/.exec(pdf.slice(startxref));
    const count = Number(header?.[1]);
    // Lines: "xref", the "0 <count>" header, the free entry, then one entry per object.
    const lines = pdf.slice(startxref).split("\n");
    for (let objectNumber = 1; objectNumber < count; objectNumber += 1) {
      const offset = Number(lines[objectNumber + 2]?.slice(0, 10));
      expect(pdf.startsWith(`${objectNumber.toString()} 0 obj`, offset)).toBe(true);
    }
  });

  it("renders locale-aware dates and amounts", () => {
    const english = ascii(renderDocument(buildTimesheetDocument(timesheet())));
    expect(english).toContain("01 Mar 2026");
    expect(english).toContain("\\200360.00");

    const italian = ascii(renderDocument(buildTimesheetDocument(timesheet({ locale: "it-IT" }))));
    expect(italian).toContain("mar");
    // The non-breaking space before the euro sign is WinAnsi byte 0xA0 (\240).
    expect(italian).toContain("360,00\\240\\200");
  });

  it("escapes parentheses, backslashes and characters outside WinAnsi", () => {
    const data = timesheet();
    const description = "Fees (net) \\ path ✓";
    const document = buildTimesheetDocument({
      ...data,
      entries: [
        {
          ...data.entries[0]!,
          description,
        },
      ],
    });
    const pdf = ascii(renderDocument(document));
    expect(pdf).toContain("Fees \\(net\\) \\\\ path ?");
  });

  it("replaces control characters with spaces", () => {
    const data = timesheet();
    const document = buildTimesheetDocument({
      ...data,
      entries: [{ ...data.entries[0]!, description: "Line\nTab\tend" }],
    });
    expect(ascii(renderDocument(document))).toContain("Line Tab end");
  });

  it("supports filled and stroked rectangles", () => {
    const document: TimesheetDocument = {
      title: "Shapes",
      pages: [
        {
          width: PAGE_WIDTH,
          height: PAGE_HEIGHT,
          elements: [
            {
              kind: "rect",
              x: 10,
              y: 10,
              width: 100,
              height: 20,
              stroke: "#ABCDEF",
              fill: "#112233",
              lineWidth: 1,
            },
            {
              kind: "rect",
              x: 10,
              y: 40,
              width: 100,
              height: 20,
              stroke: null,
              fill: "#ffffff",
              lineWidth: 0,
            },
          ],
        },
      ],
    };
    const pdf = ascii(renderDocument(document));
    expect(pdf).toContain("re f");
    expect(pdf).toContain("re S");
  });

  it("emits one page object per document page", () => {
    const pdf = ascii(
      renderDocument(buildTimesheetDocument(timesheet({ entries: manyEntries(80) }))),
    );
    const pageCount = (pdf.match(/\/Type \/Page /g) ?? []).length;
    expect(pageCount).toBeGreaterThan(1);
    expect(pdf).toContain(`/Count ${pageCount.toString()}`);
  });
});
