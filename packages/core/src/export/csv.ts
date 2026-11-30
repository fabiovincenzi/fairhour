import type { TimeEntry } from "../entries/types";

/**
 * CSV export (REP-005). Pure and deterministic: the same table always produces the same text, and
 * nothing here reads the clock, the host time zone or the file system.
 *
 * The document follows [RFC 4180](https://www.rfc-editor.org/rfc/rfc4180): comma-separated fields,
 * records terminated by CRLF, and a field containing a comma, a double quote, CR or LF wrapped in
 * double quotes with inner double quotes doubled.
 *
 * Two safety rules go beyond the RFC:
 *
 * - **Formula injection.** Spreadsheet applications evaluate a cell that starts with `=`, `+`, `-`,
 *   `@`, a tab or a carriage return as a formula. Such a cell is prefixed with an apostrophe, so
 *   Excel, LibreOffice and Google Sheets keep it as text instead of running it.
 * - **Encoding.** `options.bom` can prepend a UTF-8 byte order mark, which Excel needs to detect
 *   UTF-8 (and therefore accented descriptions) instead of the local code page.
 *
 * The entries export ({@link entriesToCsv}, {@link TIME_ENTRY_CSV_COLUMNS}) writes one row per
 * {@link EntryCsvRow} with these columns, in order:
 *
 * 1. `ID`: the entry id.
 * 2. `Project ID`: the id of the project the entry belongs to.
 * 3. `Task ID`: the task id, or empty when the entry has no task.
 * 4. `Description`: the entry description as written by the user.
 * 5. `Start`: the start instant, ISO 8601 in UTC (`Z`) or with the offset the entry carries.
 * 6. `End`: the end instant in the same form, or empty while the entry is running.
 * 7. `Billable`: `true` or `false`.
 * 8. `Tags`: the tags joined with `"; "` (semicolon and a space), or empty when there are none.
 */

/** A value that can be written in a CSV cell. Empty cells are `null` or `undefined`. */
export type CsvValue = string | number | bigint | boolean | null | undefined;

/** One column of a CSV table: the header written once and how to read a cell from a row. */
export interface CsvColumn<T> {
  /** Text of the header cell. It is escaped like every other cell. */
  readonly header: string;
  /** The value to write for a row. */
  readonly value: (row: T) => CsvValue;
}

/** How the document is framed. The defaults produce an RFC 4180 file. */
export interface CsvOptions {
  /** Record separator. RFC 4180 uses `"\r\n"`; use `"\n"` for Unix tools. */
  readonly eol?: string | undefined;
  /** Prepend a UTF-8 byte order mark so Excel detects the encoding. Defaults to `false`. */
  readonly bom?: boolean | undefined;
}

/** A cell that starts with one of these characters is treated as a formula by spreadsheets. */
const FORMULA_START = /^[=+\-@\t\r]/;

/** RFC 4180 requires quoting a field that contains a comma, a double quote, CR or LF. */
const NEEDS_QUOTES = /[",\r\n]/;

/** String form of a cell; `null` and `undefined` are empty cells. */
function toText(value: CsvValue): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return value;
  return String(value);
}

/**
 * Escapes one cell for RFC 4180 and neutralizes formula injection. A cell that starts with `=`,
 * `+`, `-`, `@`, a tab or a carriage return gets a leading apostrophe; then the field is quoted
 * only when it contains a comma, a double quote, CR or LF. An empty cell becomes the empty string.
 */
export function escapeCsvCell(value: CsvValue): string {
  const text = toText(value);
  const guarded = FORMULA_START.test(text) ? `'${text}` : text;
  return NEEDS_QUOTES.test(guarded) ? `"${guarded.replaceAll('"', '""')}"` : guarded;
}

/**
 * Serializes a table as CSV: the header row from `columns`, then one row per item. Every record is
 * followed by the record separator (CRLF by default), so the output ends with a line break.
 * Columns are escaped too, so a header cannot inject a formula either.
 */
export function toCsv<T>(
  columns: readonly CsvColumn<T>[],
  rows: readonly T[],
  options: CsvOptions = {},
): string {
  const bom = options.bom === true ? "\uFEFF" : "";
  if (columns.length === 0) return bom;
  const eol = options.eol ?? "\r\n";
  const lines = [
    columns.map((column) => escapeCsvCell(column.header)).join(","),
    ...rows.map((row) => columns.map((column) => escapeCsvCell(column.value(row))).join(",")),
  ];
  return `${bom}${lines.join(eol)}${eol}`;
}

/**
 * A time entry as the entries CSV export sees it: exactly a {@link TimeEntry}, except that the end
 * may be `null` for an entry that is still running. A plain `TimeEntry` is assignable to it.
 */
export interface EntryCsvRow extends Omit<TimeEntry, "end"> {
  readonly end: string | null;
}

/**
 * The columns of the entries CSV export, documented in the module comment. Exposed so callers can
 * show the headers, or reuse the columns in a wider table.
 */
export const TIME_ENTRY_CSV_COLUMNS: readonly CsvColumn<EntryCsvRow>[] = [
  { header: "ID", value: (entry) => entry.id },
  { header: "Project ID", value: (entry) => entry.projectId },
  { header: "Task ID", value: (entry) => entry.taskId ?? null },
  { header: "Description", value: (entry) => entry.description },
  { header: "Start", value: (entry) => entry.start },
  { header: "End", value: (entry) => entry.end },
  { header: "Billable", value: (entry) => entry.billable },
  { header: "Tags", value: (entry) => entry.tags.join("; ") },
];

/**
 * Serializes time entries as CSV with the documented columns (see the module comment). The caller
 * keeps ownership of selection and formatting: this only turns the entries it is given into text.
 */
export function entriesToCsv(entries: readonly EntryCsvRow[], options: CsvOptions = {}): string {
  return toCsv(TIME_ENTRY_CSV_COLUMNS, entries, options);
}
