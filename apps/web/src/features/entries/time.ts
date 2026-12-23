export interface LocalDateParts {
  readonly year: number;
  readonly month: number;
  readonly day: number;
  readonly hour: number;
  readonly minute: number;
  readonly second: number;
}

const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const LOCAL_DATE_TIME_PATTERN = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/;

function pad(value: number, length = 2): string {
  return String(value).padStart(length, "0");
}

/** Parse a `YYYY-MM-DD` date into UTC calendar parts; `null` when malformed. */
export function parseDate(
  date: string,
): { readonly year: number; readonly month: number; readonly day: number } | null {
  const match = DATE_PATTERN.exec(date);
  if (match === null) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const check = new Date(Date.UTC(year, month - 1, day));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }
  return { year, month, day };
}

/** Add days to a `YYYY-MM-DD` date without depending on the host time zone. */
export function addDays(date: string, days: number): string {
  const parts = parseDate(date);
  if (parts === null) throw new RangeError(`Invalid date: ${date}`);
  const next = new Date(Date.UTC(parts.year, parts.month - 1, parts.day + days));
  return `${pad(next.getUTCFullYear(), 4)}-${pad(next.getUTCMonth() + 1)}-${pad(next.getUTCDate())}`;
}

/** The Monday that starts the ISO week containing `date`. */
export function startOfWeek(date: string): string {
  const parts = parseDate(date);
  if (parts === null) throw new RangeError(`Invalid date: ${date}`);
  const weekday = new Date(Date.UTC(parts.year, parts.month - 1, parts.day)).getUTCDay();
  const offset = (weekday + 6) % 7;
  return addDays(date, -offset);
}

/** The seven dates (Monday to Sunday) of the week starting at `weekStart`. */
export function weekDates(weekStart: string): readonly string[] {
  return Array.from({ length: 7 }, (_, index) => addDays(weekStart, index));
}

const localFormatters = new Map<string, Intl.DateTimeFormat>();

function localFormatter(timeZone: string): Intl.DateTimeFormat {
  let formatter = localFormatters.get(timeZone);
  if (formatter === undefined) {
    formatter = new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    });
    localFormatters.set(timeZone, formatter);
  }
  return formatter;
}

/** The local calendar and wall-clock parts of an instant in `timeZone`. */
export function localDatePartsOfInstant(instant: string, timeZone: string): LocalDateParts {
  const date = new Date(instant);
  if (Number.isNaN(date.getTime())) throw new RangeError(`Invalid instant: ${instant}`);
  const parts = localFormatter(timeZone).formatToParts(date);
  const values = new Map(parts.map((part) => [part.type, part.value]));
  return {
    year: Number(values.get("year") ?? "0"),
    month: Number(values.get("month") ?? "1"),
    day: Number(values.get("day") ?? "1"),
    hour: Number(values.get("hour") ?? "0"),
    minute: Number(values.get("minute") ?? "0"),
    second: Number(values.get("second") ?? "0"),
  };
}

export function localDateOfInstant(instant: string, timeZone: string): string {
  const parts = localDatePartsOfInstant(instant, timeZone);
  return `${pad(parts.year, 4)}-${pad(parts.month)}-${pad(parts.day)}`;
}

/** Minutes since local midnight for an instant, floored to the minute. */
export function localMinutesOfInstant(instant: string, timeZone: string): number {
  const parts = localDatePartsOfInstant(instant, timeZone);
  return parts.hour * 60 + parts.minute;
}

function offsetMsAt(instantMs: number, timeZone: string): number {
  const parts = localDatePartsOfInstant(new Date(instantMs).toISOString(), timeZone);
  const asUtc = Date.UTC(
    parts.year,
    parts.month - 1,
    parts.day,
    parts.hour,
    parts.minute,
    parts.second,
  );
  const floored = Math.floor(instantMs / 1000) * 1000;
  return asUtc - floored;
}

function partsMatch(instantMs: number, target: LocalDateParts, timeZone: string): boolean {
  const parts = localDatePartsOfInstant(new Date(instantMs).toISOString(), timeZone);
  return (
    parts.year === target.year &&
    parts.month === target.month &&
    parts.day === target.day &&
    parts.hour === target.hour &&
    parts.minute === target.minute &&
    parts.second === target.second
  );
}

/** Convert local wall-clock parts in `timeZone` to a UTC ISO instant. */
export function localDateTimeToInstant(target: LocalDateParts, timeZone: string): string {
  if (
    target.month < 1 ||
    target.month > 12 ||
    target.day < 1 ||
    target.day > 31 ||
    target.hour > 23 ||
    target.minute > 59 ||
    target.second > 59
  ) {
    throw new RangeError("Invalid local date time");
  }
  const targetUtc = Date.UTC(
    target.year,
    target.month - 1,
    target.day,
    target.hour,
    target.minute,
    target.second,
  );
  if (Number.isNaN(targetUtc)) throw new RangeError("Invalid local date time");
  const beforeOffset = offsetMsAt(targetUtc - 86_400_000, timeZone);
  const afterOffset = offsetMsAt(targetUtc + 86_400_000, timeZone);
  const beforeCandidate = targetUtc - beforeOffset;
  const afterCandidate = targetUtc - afterOffset;
  const candidates = [beforeCandidate, afterCandidate].sort((a, b) => a - b);
  for (const candidate of candidates) {
    if (partsMatch(candidate, target, timeZone)) {
      return new Date(candidate).toISOString();
    }
  }
  // A wall-clock time skipped by a daylight-saving jump maps forward by the gap.
  return new Date(beforeCandidate).toISOString();
}

/** Convert a local date and minute offset (which may exceed 1440) to a UTC ISO instant. */
export function zonedDateTimeToInstant(
  date: string,
  minutes: number,
  timeZone: string,
  seconds = 0,
): string {
  const dayOffset = Math.floor(minutes / 1440);
  const minuteOfDay = Math.round(minutes - dayOffset * 1440);
  const adjustedDate = addDays(date, dayOffset);
  const parts = parseDate(adjustedDate);
  if (parts === null) throw new RangeError(`Invalid date: ${date}`);
  return localDateTimeToInstant(
    {
      ...parts,
      hour: Math.floor(minuteOfDay / 60),
      minute: minuteOfDay % 60,
      second: seconds,
    },
    timeZone,
  );
}

/** Format an instant as the value of a `datetime-local` input in the user's time zone. */
export function formatDateTimeLocalValue(
  instant: string,
  timeZone: string,
  options: { readonly seconds?: boolean } = {},
): string {
  const parts = localDatePartsOfInstant(instant, timeZone);
  const base = `${pad(parts.year, 4)}-${pad(parts.month)}-${pad(parts.day)}T${pad(parts.hour)}:${pad(parts.minute)}`;
  return options.seconds === true ? `${base}:${pad(parts.second)}` : base;
}

export interface ParsedDateTimeLocal {
  readonly date: string;
  readonly hour: number;
  readonly minute: number;
  readonly second: number;
}

/** Parse a `datetime-local` input value; `null` when malformed. */
export function parseDateTimeLocalValue(value: string): ParsedDateTimeLocal | null {
  const match = LOCAL_DATE_TIME_PATTERN.exec(value.trim());
  if (match === null) return null;
  const date = `${match[1] ?? ""}-${match[2] ?? ""}-${match[3] ?? ""}`;
  if (parseDate(date) === null) return null;
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const second = Number(match[6] ?? "0");
  if (hour > 23 || minute > 59 || second > 59) return null;
  return { date, hour, minute, second };
}

/** Parse a `datetime-local` input value in `timeZone` to a UTC ISO instant; `null` if invalid. */
export function parseLocalDateTimeValue(value: string, timeZone: string): string | null {
  const parsed = parseDateTimeLocalValue(value);
  if (parsed === null) return null;
  const parts = parseDate(parsed.date);
  if (parts === null) return null;
  return localDateTimeToInstant(
    { ...parts, hour: parsed.hour, minute: parsed.minute, second: parsed.second },
    timeZone,
  );
}

/** Format an ISO instant as a localized time (`09:30`) in `timeZone`. */
export function formatTime(instant: string, timeZone: string, locale: string): string {
  const date = new Date(instant);
  if (Number.isNaN(date.getTime())) return instant;
  return new Intl.DateTimeFormat(locale, {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone,
  }).format(date);
}

/** Format a `YYYY-MM-DD` local date with weekday, day and month. */
export function formatDayHeading(date: string, locale: string): string {
  const parts = parseDate(date);
  if (parts === null) return date;
  const parsed = new Date(Date.UTC(parts.year, parts.month - 1, parts.day, 12));
  return new Intl.DateTimeFormat(locale, {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  }).format(parsed);
}

/** Format a `YYYY-MM-DD` local date as a short day label (`Mon 3`). */
export function formatShortDate(date: string, locale: string): string {
  const parts = parseDate(date);
  if (parts === null) return date;
  const parsed = new Date(Date.UTC(parts.year, parts.month - 1, parts.day, 12));
  return new Intl.DateTimeFormat(locale, {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  }).format(parsed);
}
