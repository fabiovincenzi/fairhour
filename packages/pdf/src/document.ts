import { formatAmount, formatDuration, formatEntryDate, formatPeriod } from "./format";
import { labelsForLocale } from "./labels";
import type { Timesheet } from "./types";

/** A4, in PostScript points. */
export const PAGE_WIDTH = 595.28;
export const PAGE_HEIGHT = 841.89;

const MARGIN = 48;
const DATE_WIDTH = 90;
const DESCRIPTION_WIDTH = 219.28;
const DURATION_WIDTH = 80;
const AMOUNT_WIDTH = 110;
const CONTENT_WIDTH = DATE_WIDTH + DESCRIPTION_WIDTH + DURATION_WIDTH + AMOUNT_WIDTH;
const ROW_HEIGHT = 18;

const INK = "#111827";
const MUTED = "#6b7280";
const RULE = "#d1d5db";

type FontName = "regular" | "bold";
type TextAlign = "left" | "center" | "right";

/** A run of text with its baseline measured from the top edge of the page. */
export interface TextElement {
  readonly kind: "text";
  readonly text: string;
  readonly x: number;
  readonly y: number;
  readonly size: number;
  readonly font: FontName;
  readonly color: string;
  readonly align: TextAlign;
}

export interface LineElement {
  readonly kind: "line";
  readonly x1: number;
  readonly y1: number;
  readonly x2: number;
  readonly y2: number;
  readonly width: number;
  readonly color: string;
}

export interface RectElement {
  readonly kind: "rect";
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly stroke: string | null;
  readonly fill: string | null;
  readonly lineWidth: number;
}

export type DocumentElement = TextElement | LineElement | RectElement;

export interface DocumentPage {
  readonly width: number;
  readonly height: number;
  readonly elements: readonly DocumentElement[];
}

/** A renderer-independent document tree: snapshot it, then hand it to {@link renderDocument}. */
export interface TimesheetDocument {
  readonly title: string;
  readonly pages: readonly DocumentPage[];
}

interface TextOptions {
  readonly font?: FontName;
  readonly color?: string;
  readonly align?: TextAlign;
}

function text(
  value: string,
  x: number,
  y: number,
  size: number,
  options: TextOptions = {},
): TextElement {
  return {
    kind: "text",
    text: value,
    x,
    y,
    size,
    font: options.font ?? "regular",
    color: options.color ?? INK,
    align: options.align ?? "left",
  };
}

function line(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  width: number,
  color: string,
): LineElement {
  return { kind: "line", x1, y1, x2, y2, width, color };
}

function rect(
  x: number,
  y: number,
  width: number,
  height: number,
  stroke: string | null,
  fill: string | null,
  lineWidth: number,
): RectElement {
  return { kind: "rect", x, y, width, height, stroke, fill, lineWidth };
}

/** Approximate Helvetica advance widths, in multiples of the font size. */
function characterWidth(character: string, font: FontName): number {
  const code = character.charCodeAt(0);
  if (code === 32) return 0.28;
  if ("ilI.,;:'!|".includes(character)) return 0.28;
  if ("mwMW@".includes(character)) return 0.86;
  if (code >= 0x80) return 0.55;
  return font === "bold" ? 0.56 : 0.52;
}

/** Estimated text width in points, shared by the layout and the PDF renderer. */
export function measureText(value: string, size: number, font: FontName): number {
  let width = 0;
  for (const character of value) width += characterWidth(character, font);
  return width * size;
}

function truncate(value: string, maxWidth: number, size: number, font: FontName): string {
  if (measureText(value, size, font) <= maxWidth) return value;
  const ellipsis = "…";
  const ellipsisWidth = measureText(ellipsis, size, font);
  let result = "";
  let width = 0;
  for (const character of value) {
    const advance = measureText(character, size, font);
    if (width + advance + ellipsisWidth > maxWidth) break;
    result += character;
    width += advance;
  }
  return `${result.trimEnd()}${ellipsis}`;
}

/**
 * Lays out a timesheet from plain data. The result is pure and deterministic: same input, same
 * document tree (dates come from the input locale and time zone, never from the host clock).
 */
export function buildTimesheetDocument(data: Timesheet): TimesheetDocument {
  const labels = labelsForLocale(data.locale);
  const pages: DocumentPage[] = [];
  let elements: DocumentElement[] = [];
  let y = MARGIN;

  const push = (element: DocumentElement): void => {
    elements.push(element);
  };
  const flush = (): void => {
    pages.push({ width: PAGE_WIDTH, height: PAGE_HEIGHT, elements });
    elements = [];
  };

  const dateX = MARGIN;
  const descriptionX = MARGIN + DATE_WIDTH;
  const durationRight = MARGIN + DATE_WIDTH + DESCRIPTION_WIDTH + DURATION_WIDTH;
  const amountRight = PAGE_WIDTH - MARGIN;

  const drawHeader = (): void => {
    const logoWidth = 96;
    const logoHeight = 48;
    const logoX = PAGE_WIDTH - MARGIN - logoWidth;
    push(rect(logoX, y, logoWidth, logoHeight, RULE, null, 0.75));
    push(
      text(data.workspace.logoText ?? labels.logo, logoX + logoWidth / 2, y + 27, 9, {
        color: MUTED,
        align: "center",
      }),
    );
    push(text(data.workspace.name, MARGIN, y + 20, 20, { font: "bold" }));
    push(text(labels.title, MARGIN, y + 40, 10, { color: MUTED }));
    y += 60;
    push(line(MARGIN, y, amountRight, y, 1, INK));
    y += 26;
  };

  const drawInfo = (): void => {
    const periodX = MARGIN + CONTENT_WIDTH / 2;
    push(text(labels.client, MARGIN, y, 8, { color: MUTED }));
    push(text(data.client.name, MARGIN, y + 16, 11, { font: "bold" }));
    if (data.client.contact !== undefined) {
      push(text(data.client.contact, MARGIN, y + 30, 9, { color: MUTED }));
    }
    push(text(labels.period, periodX, y, 8, { color: MUTED }));
    push(text(formatPeriod(data.period, data.locale), periodX, y + 16, 11));
    y += data.client.contact === undefined ? 40 : 52;
  };

  const drawTableHeader = (): void => {
    push(text(labels.date, dateX, y + 12, 8, { font: "bold", color: MUTED }));
    push(text(labels.description, descriptionX, y + 12, 8, { font: "bold", color: MUTED }));
    push(
      text(labels.duration, durationRight, y + 12, 8, {
        font: "bold",
        color: MUTED,
        align: "right",
      }),
    );
    push(
      text(labels.amount, amountRight, y + 12, 8, {
        font: "bold",
        color: MUTED,
        align: "right",
      }),
    );
    y += 18;
    push(line(MARGIN, y, amountRight, y, 0.75, INK));
    y += 6;
  };

  const drawContinuationHeader = (): void => {
    push(text(`${data.workspace.name} · ${labels.title}`, MARGIN, y + 12, 11, { font: "bold" }));
    y += 24;
    push(line(MARGIN, y, amountRight, y, 0.75, INK));
    y += 10;
  };

  y = MARGIN;
  drawHeader();
  drawInfo();
  drawTableHeader();

  const bottom = PAGE_HEIGHT - MARGIN - 48;
  for (const entry of data.entries) {
    if (y + ROW_HEIGHT > bottom) {
      flush();
      y = MARGIN;
      drawContinuationHeader();
      drawTableHeader();
    }
    const baseline = y + 12;
    push(text(formatEntryDate(entry.start, data.locale, data.timeZone), dateX, baseline, 9));
    push(
      text(
        truncate(entry.description, DESCRIPTION_WIDTH - 8, 9, "regular"),
        descriptionX,
        baseline,
        9,
      ),
    );
    push(
      text(formatDuration(entry.durationSeconds, data.locale), durationRight, baseline, 9, {
        align: "right",
      }),
    );
    push(
      text(formatAmount(entry.amount, data.locale), amountRight, baseline, 9, { align: "right" }),
    );
    y += ROW_HEIGHT;
    push(line(MARGIN, y, amountRight, y, 0.5, RULE));
  }

  if (y + 48 > bottom) {
    flush();
    y = MARGIN;
    drawContinuationHeader();
  }
  y += 14;
  push(line(MARGIN, y, amountRight, y, 1, INK));
  y += 18;
  push(text(labels.total, MARGIN, y, 10, { font: "bold" }));
  push(
    text(formatDuration(data.totals.durationSeconds, data.locale), durationRight, y, 10, {
      font: "bold",
      align: "right",
    }),
  );
  push(
    text(formatAmount(data.totals.amount, data.locale), amountRight, y, 10, {
      font: "bold",
      align: "right",
    }),
  );
  flush();

  const pageCount = pages.length;
  return {
    title: labels.title,
    pages: pages.map((page, index) => ({
      width: page.width,
      height: page.height,
      elements: [
        ...page.elements,
        text(
          `${(index + 1).toString()} / ${pageCount.toString()}`,
          PAGE_WIDTH / 2,
          PAGE_HEIGHT - 24,
          8,
          { color: MUTED, align: "center" },
        ),
      ],
    })),
  };
}
