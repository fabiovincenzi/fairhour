import { addDays, parseDate, startOfWeek } from "../entries/time";

/** The period presets offered by the reports page. */
export const reportPeriods = ["day", "week", "month", "custom"] as const;

export type ReportPeriod = (typeof reportPeriods)[number];

/** The dimensions the reports SQL can group by. */
export const reportGroups = [
  "day",
  "week",
  "month",
  "client",
  "project",
  "task",
  "tag",
  "member",
] as const;

export type ReportGroupBy = (typeof reportGroups)[number];

export type BillableFilter = "all" | "billable" | "nonBillable";

export interface DateRange {
  readonly from: string;
  readonly to: string;
}

export interface ReportFilters extends DateRange {
  readonly period: ReportPeriod;
  readonly groupBy: ReportGroupBy;
  readonly clientId: string | null;
  readonly projectId: string | null;
  readonly taskId: string | null;
  readonly tagIds: readonly string[];
  readonly billable: BillableFilter;
}

export interface ReportQueryInput extends DateRange {
  readonly groupBy: ReportGroupBy;
  readonly clientId?: string;
  readonly projectId?: string;
  readonly taskId?: string;
  readonly tagIds?: string[];
  readonly billable?: boolean;
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_TAGS = 200;

function pad(value: number, length = 2): string {
  return String(value).padStart(length, "0");
}

function isReportPeriod(value: string | null): value is ReportPeriod {
  return value !== null && (reportPeriods as readonly string[]).includes(value);
}

export function isReportGroupBy(value: string | null): value is ReportGroupBy {
  return value !== null && (reportGroups as readonly string[]).includes(value);
}

function validDate(value: string | null): string | null {
  return value !== null && parseDate(value) !== null ? value : null;
}

function validId(value: string | null): string | null {
  return value !== null && UUID_PATTERN.test(value) ? value : null;
}

/** The inclusive local date range of a preset period containing `today`. */
export function presetRange(period: Exclude<ReportPeriod, "custom">, today: string): DateRange {
  if (period === "day") return { from: today, to: today };
  if (period === "week") {
    const from = startOfWeek(today);
    return { from, to: addDays(from, 6) };
  }
  const parts = parseDate(today);
  if (parts === null) throw new RangeError(`Invalid date: ${today}`);
  const lastDay = new Date(Date.UTC(parts.year, parts.month, 0)).getUTCDate();
  return {
    from: `${pad(parts.year, 4)}-${pad(parts.month)}-01`,
    to: `${pad(parts.year, 4)}-${pad(parts.month)}-${pad(lastDay)}`,
  };
}

/** The default report filters: the current week grouped by day, with no filters. */
export function defaultReportFilters(today: string): ReportFilters {
  return {
    period: "week",
    ...presetRange("week", today),
    groupBy: "day",
    clientId: null,
    projectId: null,
    taskId: null,
    tagIds: [],
    billable: "all",
  };
}

/** The read side of URL search params (works with Next.js's read-only params). */
export type SearchParamsReader = Pick<URLSearchParams, "get" | "getAll">;

/** Parse the shareable URL search params into report filters, falling back to defaults. */
export function parseReportFilters(params: SearchParamsReader, today: string): ReportFilters {
  const rawPeriod = params.get("period");
  const from = validDate(params.get("from"));
  const to = validDate(params.get("to"));
  const explicitRange = from !== null && to !== null && from <= to;
  const period: ReportPeriod = isReportPeriod(rawPeriod)
    ? rawPeriod
    : explicitRange
      ? "custom"
      : "week";

  const range: DateRange = explicitRange
    ? { from, to }
    : presetRange(period === "custom" ? "week" : period, today);

  const rawGroupBy = params.get("groupBy");
  const groupBy: ReportGroupBy = isReportGroupBy(rawGroupBy) ? rawGroupBy : "day";

  const tagIds = [
    ...new Set(
      params
        .getAll("tag")
        .map((tagId) => validId(tagId))
        .filter((tagId): tagId is string => tagId !== null),
    ),
  ].slice(0, MAX_TAGS);

  const rawBillable = params.get("billable");
  const billable: BillableFilter =
    rawBillable === "true" ? "billable" : rawBillable === "false" ? "nonBillable" : "all";

  return {
    period,
    ...range,
    groupBy,
    clientId: validId(params.get("clientId")),
    projectId: validId(params.get("projectId")),
    taskId: validId(params.get("taskId")),
    tagIds,
    billable,
  };
}

/** Serialize filters into shareable URL search params, including the explicit date range. */
export function filtersToSearchParams(filters: ReportFilters): URLSearchParams {
  const params = new URLSearchParams();
  params.set("period", filters.period);
  params.set("from", filters.from);
  params.set("to", filters.to);
  params.set("groupBy", filters.groupBy);
  if (filters.clientId !== null) params.set("clientId", filters.clientId);
  if (filters.projectId !== null) params.set("projectId", filters.projectId);
  if (filters.taskId !== null) params.set("taskId", filters.taskId);
  for (const tagId of filters.tagIds) params.append("tag", tagId);
  if (filters.billable !== "all") {
    params.set("billable", filters.billable === "billable" ? "true" : "false");
  }
  return params;
}

/** The reports.query input for the given filters, omitting empty optional filters. */
export function reportQueryInput(filters: ReportFilters): ReportQueryInput {
  return {
    from: filters.from,
    to: filters.to,
    groupBy: filters.groupBy,
    ...(filters.clientId === null ? {} : { clientId: filters.clientId }),
    ...(filters.projectId === null ? {} : { projectId: filters.projectId }),
    ...(filters.taskId === null ? {} : { taskId: filters.taskId }),
    ...(filters.tagIds.length === 0 ? {} : { tagIds: [...filters.tagIds] }),
    ...(filters.billable === "all" ? {} : { billable: filters.billable === "billable" }),
  };
}
