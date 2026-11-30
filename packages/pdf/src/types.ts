import { isMoney } from "@fairhour/money";
import type { Money } from "@fairhour/money";
import { z } from "zod";

/** The workspace branding shown in the document header. */
export interface TimesheetWorkspace {
  readonly name: string;
  /** Text shown inside the logo placeholder (initials, for example). Defaults to "Logo". */
  readonly logoText?: string | undefined;
}

/** The client the timesheet is addressed to. */
export interface TimesheetClient {
  readonly name: string;
  /** Optional second line, such as a contact person or an address. */
  readonly contact?: string | undefined;
}

/** Inclusive local dates (`YYYY-MM-DD`) covered by the timesheet. */
export interface TimesheetPeriod {
  readonly from: string;
  readonly to: string;
}

/** One billable line, already measured and priced by the caller. */
export interface TimesheetEntry {
  /** ISO 8601 instant with a `Z` or numeric offset; rendered in the timesheet time zone. */
  readonly start: string;
  /** The end instant, or `null` while the entry is running. */
  readonly end: string | null;
  readonly description: string;
  /** Whole seconds, as computed by the caller (never recomputed here). */
  readonly durationSeconds: number;
  readonly amount: Money;
}

/** Totals already computed by the caller: this package only formats them. */
export interface TimesheetTotals {
  readonly durationSeconds: number;
  readonly amount: Money;
}

/**
 * Everything a timesheet needs, without a database: workspace and client branding, the period,
 * already-computed entries and totals, and the presentation settings (locale and time zone).
 */
export interface Timesheet {
  readonly workspace: TimesheetWorkspace;
  readonly client: TimesheetClient;
  readonly period: TimesheetPeriod;
  /** BCP 47 locale used for dates and amounts (for example `it-IT`). */
  readonly locale: string;
  /** IANA time zone used to render entry dates (for example `Europe/Rome`). */
  readonly timeZone: string;
  readonly entries: readonly TimesheetEntry[];
  readonly totals: TimesheetTotals;
}

const localeSchema = z.string().refine(
  (locale) => {
    try {
      new Intl.DateTimeFormat(locale);
      return true;
    } catch {
      return false;
    }
  },
  { error: 'Expected a BCP 47 locale such as "en-GB" or "it-IT"' },
);

const timeZoneSchema = z.string().refine(
  (timeZone) => {
    try {
      new Intl.DateTimeFormat("en-US", { timeZone });
      return true;
    } catch {
      return false;
    }
  },
  { error: 'Expected an IANA time zone such as "Europe/Rome"' },
);

const moneySchema = z.custom<Money>(isMoney, {
  error: "Expected a Money from @fairhour/money",
});

const durationSchema = z.number().int().nonnegative();

const entrySchema = z
  .object({
    start: z.iso.datetime({ offset: true }),
    end: z.iso.datetime({ offset: true }).nullable(),
    description: z.string(),
    durationSeconds: durationSchema,
    amount: moneySchema,
  })
  .refine((entry) => entry.end === null || Date.parse(entry.end) >= Date.parse(entry.start), {
    error: "The end of a timesheet entry cannot be before its start",
    path: ["end"],
  });

/** Runtime boundary for {@link Timesheet}: untyped input in, validated data out. */
export const timesheetSchema: z.ZodType<Timesheet> = z
  .object({
    workspace: z.object({
      name: z.string().min(1),
      logoText: z.string().min(1).optional(),
    }),
    client: z.object({
      name: z.string().min(1),
      contact: z.string().min(1).optional(),
    }),
    period: z.object({
      from: z.iso.date(),
      to: z.iso.date(),
    }),
    locale: localeSchema,
    timeZone: timeZoneSchema,
    entries: z.array(entrySchema),
    totals: z.object({
      durationSeconds: durationSchema,
      amount: moneySchema,
    }),
  })
  .refine((timesheet) => timesheet.period.from <= timesheet.period.to, {
    error: "The start of the period cannot be after its end",
    path: ["period", "to"],
  });

/** Validates plain input at the boundary before it reaches the renderer. */
export function parseTimesheet(input: unknown): Timesheet {
  return timesheetSchema.parse(input);
}
