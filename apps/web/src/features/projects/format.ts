import type { ClientDto, ProjectDto, RateUnit } from "./types";

/** Remove insignificant leading and trailing zeros from a decimal string. */
export function trimDecimal(value: string): string {
  const negative = value.startsWith("-");
  const unsigned = negative ? value.slice(1) : value;
  const [integerPart = "0", fractionPart = ""] = unsigned.split(".");
  const normalizedInteger = integerPart.replace(/^0+(?=\d)/, "") || "0";
  const normalizedFraction = fractionPart.replace(/0+$/, "");
  const body =
    normalizedFraction === "" ? normalizedInteger : `${normalizedInteger}.${normalizedFraction}`;
  if (body === "0") return body;
  return negative ? `-${body}` : body;
}

function fractionDigits(value: string): number {
  const index = value.indexOf(".");
  return index === -1 ? 0 : value.length - index - 1;
}

function formatCurrency(
  amount: string,
  currency: string,
  locale: string,
  options: { readonly trimTrailingZeros: boolean },
): string {
  const normalized = trimDecimal(amount);
  try {
    const formatter = options.trimTrailingZeros
      ? new Intl.NumberFormat(locale, {
          style: "currency",
          currency,
          minimumFractionDigits: 0,
          maximumFractionDigits: fractionDigits(normalized),
        })
      : new Intl.NumberFormat(locale, { style: "currency", currency });
    return formatter.format(normalized as unknown as number);
  } catch {
    return `${normalized} ${currency}`;
  }
}

/** Format a money amount using the currency's usual decimals (`€1,500.00`). */
export function formatMoneyAmount(amount: string, currency: string, locale: string): string {
  return formatCurrency(amount, currency, locale, { trimTrailingZeros: false });
}

/** Format a unit rate without insignificant decimals (`€60`). */
export function formatRateAmount(amount: string, currency: string, locale: string): string {
  return formatCurrency(amount, currency, locale, { trimTrailingZeros: true });
}

/** Format a rate with its translated unit suffix (`/h`, `/d`). */
export function formatRateWithUnit(
  rate: string,
  unit: RateUnit,
  suffixes: { readonly hour: string; readonly day: string },
): string {
  return `${rate}${unit === "hour" ? suffixes.hour : suffixes.day}`;
}

/** Format an ISO date (`YYYY-MM-DD`) without shifting it through the host time zone. */
export function formatLocalDate(date: string, locale: string): string {
  const parsed = new Date(`${date}T00:00:00.000Z`);
  if (Number.isNaN(parsed.getTime())) return date;
  return new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" }).format(parsed);
}

/**
 * Parse decimal hours into whole seconds. Returns `null` for a non-positive, malformed or
 * sub-second value; the conversion uses integer arithmetic only.
 */
export function parseHoursToSeconds(value: string): bigint | null {
  const trimmed = value.trim();
  if (!/^\d+(?:\.\d+)?$/.test(trimmed)) return null;
  const [whole = "0", fraction = ""] = trimmed.split(".");
  const scale = 10n ** BigInt(fraction.length);
  const numerator = BigInt(`${whole}${fraction}`) * 3600n;
  if (numerator % scale !== 0n) return null;
  return numerator / scale;
}

/** Show a number of seconds as decimal hours with at most four fractional digits. */
export function formatSecondsAsHours(seconds: bigint): string {
  if (seconds <= 0n) return "0";
  const whole = seconds / 3600n;
  let remainder = seconds % 3600n;
  if (remainder === 0n) return whole.toString();
  let fraction = "";
  for (let index = 0; index < 4 && remainder !== 0n; index += 1) {
    remainder *= 10n;
    fraction += (remainder / 3600n).toString();
    remainder %= 3600n;
  }
  return `${whole.toString()}.${fraction.replace(/0+$/, "")}`;
}

interface DecimalParts {
  readonly coefficient: bigint;
  readonly scale: number;
}

function decimalParts(value: string): DecimalParts | null {
  if (!/^\d+(?:\.\d+)?$/.test(value)) return null;
  const [whole = "0", fraction = ""] = value.split(".");
  return { coefficient: BigInt(`${whole}${fraction}`), scale: fraction.length };
}

/** Compare two non-negative decimal strings exactly; `null` when either is malformed. */
export function compareDecimalStrings(left: string, right: string): number | null {
  const a = decimalParts(left);
  const b = decimalParts(right);
  if (a === null || b === null) return null;
  const scale = Math.max(a.scale, b.scale);
  const scaledA = a.coefficient * 10n ** BigInt(scale - a.scale);
  const scaledB = b.coefficient * 10n ** BigInt(scale - b.scale);
  if (scaledA < scaledB) return -1;
  return scaledA > scaledB ? 1 : 0;
}

/** Whether a decimal string is positive (`> 0`). */
export function isPositiveDecimal(value: string): boolean {
  const comparison = compareDecimalStrings(value, "0");
  return comparison !== null && comparison > 0;
}

/** Parse comma-separated positive thresholds; `null` when empty, malformed or non-positive. */
export function parseThresholds(value: string): string[] | null {
  const parts = value
    .split(",")
    .map((part) => part.trim())
    .filter((part) => part !== "");
  if (parts.length === 0) return null;
  if (parts.some((part) => !isPositiveDecimal(part))) return null;
  return parts;
}

/** Exact decimal ratio (`0.8`) as a percentage string (`80%`), without floating point. */
export function formatThresholdPercent(value: string): string {
  const parts = decimalParts(value);
  if (parts === null) return value;
  const percent = parts.coefficient * 100n;
  const digits = percent.toString();
  let formatted: string;
  if (parts.scale === 0) {
    formatted = digits;
  } else {
    const padded = digits.padStart(parts.scale + 1, "0");
    const integerPart = padded.slice(0, -parts.scale);
    const fractionPart = padded.slice(-parts.scale).replace(/0+$/, "");
    formatted = fractionPart === "" ? integerPart : `${integerPart}.${fractionPart}`;
  }
  return `${formatted}%`;
}

/** The rate unit a project resolves for: days for day-rate projects, hours otherwise. */
export function rateUnitForProject(project: Pick<ProjectDto, "billingMode">): RateUnit {
  return project.billingMode === "day-rate" ? "day" : "hour";
}

export interface ProjectGroup {
  readonly clientId: string;
  readonly client: ClientDto | undefined;
  readonly projects: readonly ProjectDto[];
}

/** Group projects by client, ordered by client name, with unknown clients last. */
export function groupProjectsByClient(
  projects: readonly ProjectDto[],
  clients: readonly ClientDto[],
): readonly ProjectGroup[] {
  const clientsById = new Map(clients.map((client) => [client.id, client]));
  const groups = new Map<string, ProjectDto[]>();
  for (const project of projects) {
    const existing = groups.get(project.clientId);
    if (existing === undefined) groups.set(project.clientId, [project]);
    else existing.push(project);
  }

  return [...groups.entries()]
    .map(([clientId, groupedProjects]) => ({
      clientId,
      client: clientsById.get(clientId),
      projects: groupedProjects,
    }))
    .sort((left, right) => {
      const leftName = left.client?.name.toLowerCase() ?? "\uffff";
      const rightName = right.client?.name.toLowerCase() ?? "\uffff";
      if (leftName < rightName) return -1;
      if (leftName > rightName) return 1;
      return left.clientId.localeCompare(right.clientId);
    });
}
