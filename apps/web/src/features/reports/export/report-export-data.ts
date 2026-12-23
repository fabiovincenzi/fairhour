import {
  MissingRateError,
  RateCurrencyMismatchError,
  dayRateDays,
  epochSeconds,
  hoursFromSeconds,
  localDateOf,
  type ResolvedRate,
} from "@fairhour/core";
import {
  ClientsRepository,
  NotFoundError,
  ProjectsRepository,
  RatesRepository,
  TagsRepository,
  TimeEntriesRepository,
  WorkspaceSettingsRepository,
  type Project,
  type TimeEntry,
  type UserProfile,
  type WorkspaceScope,
} from "@fairhour/db";
import {
  assertCurrencyCode,
  divideAndRound,
  extend,
  minorUnitExponent,
  money,
  type CurrencyCode,
  type Decimal,
  type Money,
} from "@fairhour/money";

import { addDays, zonedDateTimeToInstant } from "../../entries/time";
import type { ReportFilters } from "../filters";
import type { ReportExportData, ReportExportEntry } from "./timesheet";

export interface LoadReportExportDataInput {
  readonly scope: WorkspaceScope;
  readonly profile: UserProfile;
  readonly filters: ReportFilters;
  /** The display locale from the request, falling back to the account locale. */
  readonly locale: string | null;
}

function resolveCurrency(value: string, fallback: CurrencyCode): CurrencyCode {
  try {
    return assertCurrencyCode(value);
  } catch {
    return fallback;
  }
}

async function listAllEntries(
  scope: WorkspaceScope,
  filters: ReportFilters,
  periodEnd: string,
): Promise<readonly TimeEntry[]> {
  const repository = scope.repository(TimeEntriesRepository);
  const entries: TimeEntry[] = [];
  let cursor: string | undefined;
  for (;;) {
    const page = await repository.list({
      limit: 200,
      to: periodEnd,
      ...(cursor === undefined ? {} : { cursor }),
      ...(filters.clientId === null ? {} : { clientId: filters.clientId }),
      ...(filters.projectId === null ? {} : { projectId: filters.projectId }),
      ...(filters.taskId === null ? {} : { taskId: filters.taskId }),
      ...(filters.tagIds.length === 0 ? {} : { tagIds: [...filters.tagIds] }),
      ...(filters.billable === "all" ? {} : { billable: filters.billable === "billable" }),
    });
    entries.push(...page.items);
    if (page.nextCursor === null) return entries;
    cursor = page.nextCursor;
  }
}

async function listAllProjects(
  scope: WorkspaceScope,
  clientId: string | null,
): Promise<readonly Project[]> {
  const repository = scope.repository(ProjectsRepository);
  const projects: Project[] = [];
  let cursor: string | undefined;
  for (;;) {
    const page = await repository.list({
      limit: 200,
      includeArchived: true,
      ...(cursor === undefined ? {} : { cursor }),
      ...(clientId === null ? {} : { clientId }),
    });
    projects.push(...page.items);
    if (page.nextCursor === null) return projects;
    cursor = page.nextCursor;
  }
}

async function listAllTagNames(scope: WorkspaceScope): Promise<ReadonlyMap<string, string>> {
  const repository = scope.repository(TagsRepository);
  const names = new Map<string, string>();
  let cursor: string | undefined;
  for (;;) {
    const page = await repository.list({
      limit: 200,
      includeArchived: true,
      ...(cursor === undefined ? {} : { cursor }),
    });
    for (const tag of page.items) names.set(tag.id, tag.name);
    if (page.nextCursor === null) return names;
    cursor = page.nextCursor;
  }
}

function entryOverlapsPeriod(
  entry: Pick<TimeEntry, "startedAt" | "endedAt" | "durationSeconds">,
  periodStartSeconds: bigint,
  periodEndSeconds: bigint,
): boolean {
  const start = epochSeconds(entry.startedAt);
  const end = entry.endedAt === null ? start + entry.durationSeconds : epochSeconds(entry.endedAt);
  return start < periodEndSeconds && end > periodStartSeconds;
}

/**
 * Load everything a report export needs: the workspace and client branding, the filtered entries
 * in chronological order, their exact billable amounts and the total, using the same filters as
 * the reports dashboard and the account's time zone.
 */
export async function loadReportExportData(
  input: LoadReportExportDataInput,
): Promise<ReportExportData> {
  const { scope, profile, filters } = input;
  const timeZone = profile.timeZone;
  const locale = input.locale ?? profile.locale;

  const workspace = await scope.repository(WorkspaceSettingsRepository).get();
  const client =
    filters.clientId === null
      ? null
      : await scope.repository(ClientsRepository).get(filters.clientId);
  if (filters.clientId !== null && client === null) {
    throw new NotFoundError("client", filters.clientId);
  }

  const periodStart = zonedDateTimeToInstant(filters.from, 0, timeZone);
  const periodEnd = zonedDateTimeToInstant(addDays(filters.to, 1), 0, timeZone);
  const periodStartSeconds = epochSeconds(periodStart);
  const periodEndSeconds = epochSeconds(periodEnd);

  const rawEntries = await listAllEntries(scope, filters, periodEnd);
  const entries = rawEntries
    .filter((entry) => entryOverlapsPeriod(entry, periodStartSeconds, periodEndSeconds))
    .sort((left, right) => {
      const leftStart = epochSeconds(left.startedAt);
      const rightStart = epochSeconds(right.startedAt);
      if (leftStart !== rightStart) return leftStart < rightStart ? -1 : 1;
      return left.id < right.id ? -1 : left.id > right.id ? 1 : 0;
    });

  const [projects, tagNames] = await Promise.all([
    listAllProjects(scope, filters.clientId),
    listAllTagNames(scope),
  ]);
  const projectsById = new Map(projects.map((project) => [project.id, project]));

  const rates = scope.repository(RatesRepository);
  const rateCache = new Map<string, Promise<ResolvedRate | null>>();
  function resolveRate(
    projectId: string,
    clientId: string,
    taskId: string | null,
    unit: "hour" | "day",
  ): Promise<ResolvedRate | null> {
    const key = `${clientId}|${projectId}|${taskId ?? ""}|${unit}`;
    const existing = rateCache.get(key);
    if (existing !== undefined) return existing;
    const pending = rates
      .resolve({
        clientId,
        projectId,
        unit,
        ...(taskId === null ? {} : { taskId }),
      })
      .catch((error: unknown) => {
        if (error instanceof MissingRateError) return null;
        throw error;
      });
    rateCache.set(key, pending);
    return pending;
  }

  interface PreparedEntry {
    readonly entry: TimeEntry;
    readonly dayRateGroup: { readonly key: string; readonly seconds: bigint } | null;
    readonly rate:
      | { readonly kind: "hourly"; readonly rate: ResolvedRate }
      | {
          readonly kind: "day-rate";
          readonly rate: ResolvedRate;
          readonly key: string;
          readonly hoursPerDay: Decimal;
          readonly halfDayMaxHours: Decimal;
        }
      | null;
  }

  function dayRateGroupKey(projectId: string, date: string): string {
    return `${projectId}|${date}`;
  }

  const prepared: PreparedEntry[] = await Promise.all(
    entries.map(async (entry): Promise<PreparedEntry> => {
      if (!entry.billable || entry.projectId === null) {
        return { entry, dayRateGroup: null, rate: null };
      }
      const project = projectsById.get(entry.projectId);
      if (project === undefined) {
        return { entry, dayRateGroup: null, rate: null };
      }
      if (project.billingMode === "fixed") {
        return { entry, dayRateGroup: null, rate: null };
      }
      const dayRateKey =
        project.billingMode === "day-rate"
          ? dayRateGroupKey(project.id, localDateOf(entry.startedAt, timeZone))
          : null;
      const dayRateGroup =
        dayRateKey === null ? null : { key: dayRateKey, seconds: entry.durationSeconds };
      const unit = project.billingMode === "day-rate" ? "day" : "hour";
      const resolved = await resolveRate(project.id, project.clientId, entry.taskId, unit);
      if (resolved === null) return { entry, dayRateGroup, rate: null };
      if (project.billingMode === "hourly") {
        return { entry, dayRateGroup, rate: { kind: "hourly", rate: resolved } };
      }
      if (dayRateKey === null || project.hoursPerDay === null || project.halfDayMaxHours === null) {
        return { entry, dayRateGroup, rate: null };
      }
      return {
        entry,
        dayRateGroup,
        rate: {
          kind: "day-rate",
          rate: resolved,
          key: dayRateKey,
          hoursPerDay: project.hoursPerDay,
          halfDayMaxHours: project.halfDayMaxHours,
        },
      };
    }),
  );

  const dayRateSeconds = new Map<string, bigint>();
  for (const item of prepared) {
    if (item.dayRateGroup === null) continue;
    const current = dayRateSeconds.get(item.dayRateGroup.key) ?? 0n;
    dayRateSeconds.set(item.dayRateGroup.key, current + item.dayRateGroup.seconds);
  }

  function splitDayRateAmount(
    rate: ResolvedRate,
    quantity: Decimal,
    entrySeconds: bigint,
    daySeconds: bigint,
  ): Money {
    if (daySeconds <= 0n || entrySeconds <= 0n) return money(0n, rate.rate.currency);
    const shift = minorUnitExponent(rate.rate.currency) - rate.rate.amount.scale - quantity.scale;
    const product = rate.rate.amount.coefficient * quantity.coefficient * entrySeconds;
    const minor =
      shift >= 0
        ? divideAndRound(product * 10n ** BigInt(shift), daySeconds, "halfUp")
        : divideAndRound(product, daySeconds * 10n ** BigInt(-shift), "halfUp");
    return money(minor, rate.rate.currency);
  }

  const priced = prepared.map(({ entry, rate }) => {
    if (rate === null) return { entry, amount: null };
    if (rate.kind === "hourly") {
      return {
        entry,
        amount: extend(
          rate.rate.rate,
          hoursFromSeconds(entry.durationSeconds, 8, "halfUp"),
          "halfUp",
        ),
      };
    }
    const daySeconds = dayRateSeconds.get(rate.key) ?? entry.durationSeconds;
    const quantity = dayRateDays([daySeconds], {
      kind: "day-rate",
      hoursPerDay: rate.hoursPerDay,
      halfDayMaxHours: rate.halfDayMaxHours,
    });
    return {
      entry,
      amount: splitDayRateAmount(rate.rate, quantity, entry.durationSeconds, daySeconds),
    };
  });

  const pricedCurrencies = new Set<CurrencyCode>();
  for (const item of priced) {
    if (item.amount !== null) pricedCurrencies.add(item.amount.currency);
  }
  const fallbackCurrency = resolveCurrency(workspace.defaultCurrency, "EUR");
  const [onlyPricedCurrency] = pricedCurrencies;
  const currency =
    client !== null
      ? resolveCurrency(client.currency, fallbackCurrency)
      : pricedCurrencies.size === 1 && onlyPricedCurrency !== undefined
        ? onlyPricedCurrency
        : fallbackCurrency;

  for (const item of priced) {
    if (item.amount !== null && item.amount.currency !== currency) {
      throw new RateCurrencyMismatchError(item.amount.currency, currency);
    }
  }

  const exportEntries: ReportExportEntry[] = priced.map(({ entry, amount }) => ({
    id: entry.id,
    projectId: entry.projectId,
    taskId: entry.taskId,
    description: entry.description,
    start: entry.startedAt,
    end: entry.endedAt,
    durationSeconds: entry.durationSeconds,
    billable: entry.billable,
    tagNames: (entry.tagIds ?? []).map((tagId) => tagNames.get(tagId) ?? tagId),
    amount: amount ?? money(0n, currency),
  }));

  let clientSummary: ReportExportData["client"];
  if (client === null) {
    clientSummary = { name: workspace.name };
  } else {
    const contactParts: string[] = [];
    if (
      client.legalName !== null &&
      client.legalName.trim() !== "" &&
      client.legalName !== client.name
    ) {
      contactParts.push(client.legalName);
    }
    if (client.email !== null && client.email.trim() !== "") contactParts.push(client.email);
    const contact = contactParts.length === 0 ? undefined : contactParts.join(" · ");
    clientSummary = {
      name: client.name,
      ...(contact === undefined ? {} : { contact }),
    };
  }

  return {
    workspace: { name: workspace.name },
    client: clientSummary,
    filters,
    locale,
    timeZone,
    currency,
    entries: exportEntries,
  };
}
