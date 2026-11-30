/**
 * `@fairhour/pdf`: render a PDF timesheet for a client and period from plain data. The package
 * never reads the database, the clock or the host time zone: entries, totals, locale and time
 * zone are inputs.
 */
import { buildTimesheetDocument } from "./document";
import { renderDocument } from "./pdf";
import type { Timesheet } from "./types";

export { parseTimesheet, timesheetSchema } from "./types";
export type {
  Timesheet,
  TimesheetClient,
  TimesheetEntry,
  TimesheetPeriod,
  TimesheetTotals,
  TimesheetWorkspace,
} from "./types";

export { PAGE_HEIGHT, PAGE_WIDTH, buildTimesheetDocument } from "./document";
export type {
  DocumentElement,
  DocumentPage,
  LineElement,
  RectElement,
  TextElement,
  TimesheetDocument,
} from "./document";

export { renderDocument } from "./pdf";

export { formatAmount, formatDuration, formatEntryDate, formatPeriod } from "./format";

/** Builds the document tree and serialises it to PDF bytes in one step. */
export function renderTimesheet(timesheet: Timesheet): Uint8Array {
  return renderDocument(buildTimesheetDocument(timesheet));
}
