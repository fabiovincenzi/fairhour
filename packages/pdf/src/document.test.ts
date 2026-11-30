import { describe, expect, it } from "vitest";

import { manyEntries, timesheet } from "../test/timesheet";
import { PAGE_HEIGHT, PAGE_WIDTH, buildTimesheetDocument } from "./document";
import type { DocumentElement, TextElement } from "./document";

function textElements(elements: readonly DocumentElement[]): TextElement[] {
  return elements.filter((element): element is TextElement => element.kind === "text");
}

describe("buildTimesheetDocument", () => {
  it("matches the rendered document structure snapshot", () => {
    expect(buildTimesheetDocument(timesheet())).toMatchSnapshot();
  });

  it("uses the document language and workspace logo placeholder", () => {
    const document = buildTimesheetDocument(
      timesheet({ locale: "it-IT", workspace: { name: "Studio Acme", logoText: "SA" } }),
    );
    const elements = document.pages[0]?.elements ?? [];
    const texts = textElements(elements).map((element) => element.text);
    expect(document.title).toBe("Foglio ore");
    expect(texts).toContain("Studio Acme");
    expect(texts).toContain("SA");
    expect(texts).toContain("Foglio ore");
    expect(texts.some((value) => value.includes("mar"))).toBe(true);
    expect(elements.some((element) => element.kind === "rect")).toBe(true);
  });

  it("uses the default logo label when the workspace has no logo text", () => {
    const texts = textElements(buildTimesheetDocument(timesheet()).pages[0]?.elements ?? []).map(
      (element) => element.text,
    );
    expect(texts).toContain("Logo");
  });

  it("starts on A4 and places a page number on every page", () => {
    const document = buildTimesheetDocument(timesheet());
    expect(document.pages[0]?.width).toBe(PAGE_WIDTH);
    expect(document.pages[0]?.height).toBe(PAGE_HEIGHT);
    const texts = textElements(document.pages[0]?.elements ?? []).map((element) => element.text);
    expect(texts).toContain("1 / 1");
  });

  it("starts a new page when the entries do not fit and repeats the header", () => {
    const document = buildTimesheetDocument(timesheet({ entries: manyEntries(80) }));
    expect(document.pages.length).toBeGreaterThan(1);
    const secondPageTexts = textElements(document.pages[1]?.elements ?? []).map(
      (element) => element.text,
    );
    expect(secondPageTexts.some((value) => value.includes("Acme Studio"))).toBe(true);
    expect(secondPageTexts).toContain("Date");
    expect(secondPageTexts).toContain(`2 / ${document.pages.length.toString()}`);
  });

  it("truncates a description that is wider than its column", () => {
    const document = buildTimesheetDocument(
      timesheet({
        entries: [
          {
            ...timesheet().entries[0]!,
            description: "A very long description ".repeat(20),
          },
        ],
      }),
    );
    const texts = textElements(document.pages[0]?.elements ?? []).map((element) => element.text);
    expect(texts.some((value) => value.endsWith("…"))).toBe(true);
  });

  it("renders a client without a contact line", () => {
    const document = buildTimesheetDocument(timesheet({ client: { name: "Globex Corporation" } }));
    const texts = textElements(document.pages[0]?.elements ?? []).map((element) => element.text);
    expect(texts).toContain("Globex Corporation");
    expect(texts).not.toContain("Ada Lovelace");
  });

  it("moves the totals to a new page when the rows fill the page", () => {
    const document = buildTimesheetDocument(timesheet({ entries: manyEntries(28) }));
    expect(document.pages.length).toBe(2);
    const lastPageTexts = textElements(document.pages.at(-1)?.elements ?? []).map(
      (element) => element.text,
    );
    expect(lastPageTexts).toContain("Total");
    expect(lastPageTexts).toContain("2 / 2");
  });

  it("still renders the totals for an empty timesheet", () => {
    const document = buildTimesheetDocument(timesheet({ entries: [] }));
    const texts = textElements(document.pages[0]?.elements ?? []).map((element) => element.text);
    expect(texts).toContain("Total");
    expect(texts).toContain("€360.00");
  });
});
