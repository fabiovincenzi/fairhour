import { measureText } from "./document";
import type {
  DocumentElement,
  DocumentPage,
  RectElement,
  TextElement,
  TimesheetDocument,
} from "./document";

/**
 * The subset of Windows-1252 (WinAnsi) that differs from Latin-1. The base-14 Helvetica fonts use
 * WinAnsiEncoding, so text stays readable in every PDF viewer without embedding a font.
 */
const WIN_ANSI: Readonly<Record<number, number>> = {
  0x20ac: 0x80,
  0x201a: 0x82,
  0x0192: 0x83,
  0x201e: 0x84,
  0x2026: 0x85,
  0x2020: 0x86,
  0x2021: 0x87,
  0x02c6: 0x88,
  0x2030: 0x89,
  0x0160: 0x8a,
  0x2039: 0x8b,
  0x0152: 0x8c,
  0x017d: 0x8e,
  0x2018: 0x91,
  0x2019: 0x92,
  0x201c: 0x93,
  0x201d: 0x94,
  0x2022: 0x95,
  0x2013: 0x96,
  0x2014: 0x97,
  0x02dc: 0x98,
  0x2122: 0x99,
  0x0161: 0x9a,
  0x203a: 0x9b,
  0x0153: 0x9c,
  0x017e: 0x9e,
  0x0178: 0x9f,
};

const numberFormat = new Intl.NumberFormat("en-US", {
  useGrouping: false,
  maximumFractionDigits: 3,
});

function number(value: number): string {
  return numberFormat.format(value);
}

function encodeWinAnsi(value: string): number[] {
  const bytes: number[] = [];
  for (const character of value) {
    // Every supported character is in the BMP; anything above Latin-1 becomes "?" below.
    const code = character.charCodeAt(0);
    if (code < 32) {
      bytes.push(0x20);
    } else if (code <= 0x7f || (code >= 0xa0 && code <= 0xff)) {
      bytes.push(code);
    } else {
      bytes.push(WIN_ANSI[code] ?? 0x3f);
    }
  }
  return bytes;
}

/** A PDF literal string, with WinAnsi bytes escaped as octal sequences where needed. */
function literalString(value: string): string {
  let result = "";
  for (const byte of encodeWinAnsi(value)) {
    if (byte === 0x5c) result += "\\\\";
    else if (byte === 0x28) result += "\\(";
    else if (byte === 0x29) result += "\\)";
    else if (byte < 32 || byte > 126) result += `\\${byte.toString(8).padStart(3, "0")}`;
    else result += String.fromCharCode(byte);
  }
  return `(${result})`;
}

const HEX_DIGITS = "0123456789abcdef";

function nibble(code: number): number {
  // `| 0x20` maps A-F to a-f and leaves the digits unchanged.
  return HEX_DIGITS.indexOf(String.fromCharCode(code | 0x20));
}

function hexByte(pair: string): number {
  return nibble(pair.charCodeAt(0)) * 16 + nibble(pair.charCodeAt(1));
}

function color(hex: string): string {
  const red = hexByte(hex.slice(1, 3)) / 255;
  const green = hexByte(hex.slice(3, 5)) / 255;
  const blue = hexByte(hex.slice(5, 7)) / 255;
  return `${number(red)} ${number(green)} ${number(blue)}`;
}

function textCommand(element: TextElement, pageHeight: number): string {
  const width = measureText(element.text, element.size, element.font);
  const offset = element.align === "left" ? 0 : element.align === "right" ? -width : -width / 2;
  const font = element.font === "bold" ? "F2" : "F1";
  return (
    `${color(element.color)} rg\n` +
    `BT /${font} ${number(element.size)} Tf ` +
    `1 0 0 1 ${number(element.x + offset)} ${number(pageHeight - element.y)} Tm ` +
    `${literalString(element.text)} Tj ET`
  );
}

function rectCommands(element: RectElement, pageHeight: number): string[] {
  const y = pageHeight - element.y - element.height;
  const box = `${number(element.x)} ${number(y)} ${number(element.width)} ${number(element.height)} re`;
  const commands: string[] = [];
  if (element.fill !== null) commands.push(`${color(element.fill)} rg`, `${box} f`);
  if (element.stroke !== null) {
    commands.push(`${color(element.stroke)} RG`, `${number(element.lineWidth)} w`, `${box} S`);
  }
  return commands;
}

function elementCommands(element: DocumentElement, pageHeight: number): string {
  switch (element.kind) {
    case "text":
      return textCommand(element, pageHeight);
    case "line":
      return (
        `${color(element.color)} RG\n${number(element.width)} w\n` +
        `${number(element.x1)} ${number(pageHeight - element.y1)} m ` +
        `${number(element.x2)} ${number(pageHeight - element.y2)} l S`
      );
    case "rect":
      return rectCommands(element, pageHeight).join("\n");
  }
}

function contentStream(page: DocumentPage): string {
  return page.elements
    .map((element) => elementCommands(element, page.height))
    .filter((commands) => commands !== "")
    .join("\n");
}

/**
 * Serialises a document tree to a valid PDF 1.4 file. No dependency, no clock, no randomness:
 * the same tree always produces the same bytes.
 */
export function renderDocument(document: TimesheetDocument): Uint8Array {
  const bodies: string[] = [];
  const reserve = (): number => {
    bodies.push("");
    return bodies.length;
  };
  const add = (body: string): number => {
    bodies.push(body);
    return bodies.length;
  };
  const set = (id: number, body: string): void => {
    bodies[id - 1] = body;
  };

  const catalogId = reserve();
  const pagesId = reserve();
  const regularFontId = add(
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
  );
  const boldFontId = add(
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>",
  );

  const pageIds: number[] = [];
  for (const page of document.pages) {
    const content = contentStream(page);
    const contentId = add(
      `<< /Length ${content.length.toString()} >>\nstream\n${content}\nendstream`,
    );
    const pageId = add(
      `<< /Type /Page /Parent ${pagesId.toString()} 0 R ` +
        `/MediaBox [0 0 ${number(page.width)} ${number(page.height)}] ` +
        `/Resources << /Font << /F1 ${regularFontId.toString()} 0 R /F2 ${boldFontId.toString()} 0 R >> >> ` +
        `/Contents ${contentId.toString()} 0 R >>`,
    );
    pageIds.push(pageId);
  }

  set(
    pagesId,
    `<< /Type /Pages /Kids [${pageIds.map((id) => `${id.toString()} 0 R`).join(" ")}] /Count ${pageIds.length.toString()} >>`,
  );
  set(catalogId, `<< /Type /Catalog /Pages ${pagesId.toString()} 0 R >>`);

  const header = "%PDF-1.4\n";
  const chunks: string[] = [header];
  let offset = header.length;
  const offsets: number[] = [];
  for (const [index, body] of bodies.entries()) {
    offsets.push(offset);
    const object = `${(index + 1).toString()} 0 obj\n${body}\nendobj\n`;
    chunks.push(object);
    offset += object.length;
  }

  const xrefOffset = offset;
  chunks.push(`xref\n0 ${(bodies.length + 1).toString()}\n`);
  chunks.push("0000000000 65535 f \n");
  for (const objectOffset of offsets) {
    chunks.push(`${objectOffset.toString().padStart(10, "0")} 00000 n \n`);
  }
  chunks.push(
    `trailer\n<< /Size ${(bodies.length + 1).toString()} /Root ${catalogId.toString()} 0 R >>\n` +
      `startxref\n${xrefOffset.toString()}\n%%EOF\n`,
  );

  const text = chunks.join("");
  const bytes = new Uint8Array(text.length);
  for (let index = 0; index < text.length; index += 1) {
    bytes[index] = text.charCodeAt(index) & 0xff;
  }
  return bytes;
}
