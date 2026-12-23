import { epochSeconds, instantFromEpochSeconds, parseQuickAdd } from "@fairhour/core";
import type {
  QuickAddDraft,
  QuickAddLocale,
  QuickAddOptions,
  QuickAddProject,
} from "@fairhour/core";

import { parseDate, zonedDateTimeToInstant } from "../entries/time";

/** Local minute of day used when a quick-add sentence gives a date and duration but no range. */
export const QUICK_ADD_DEFAULT_START_MINUTES = 9 * 60;

/** Inputs the web quick add derives from the user's environment and workspace data. */
export interface QuickAddContext {
  readonly now: string;
  readonly timeZone: string;
  readonly locale: string;
  readonly projects: readonly QuickAddProject[];
  readonly tags: readonly string[];
}

/** The start and end instants of an entry that can be saved from a parsed draft. */
export interface QuickAddEntryPlan {
  readonly startedAt: string;
  readonly endedAt: string;
  readonly durationSeconds: bigint;
}

/** The parser has English and Italian keywords; every other interface locale uses English. */
export function quickAddParserLocale(locale: string): QuickAddLocale {
  return locale.toLowerCase().startsWith("it") ? "it" : "en";
}

/** Format a parsed `YYYY-MM-DD` local date, including the year, in the interface locale. */
export function formatQuickAddDate(date: string, locale: string): string {
  const parts = parseDate(date);
  if (parts === null) return date;
  const parsed = new Date(Date.UTC(parts.year, parts.month - 1, parts.day, 12));
  return new Intl.DateTimeFormat(locale, {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  }).format(parsed);
}

/** Match workspace projects with their client name so the parser can find either by name. */
export function quickAddProjects(
  projects: readonly {
    readonly id: string;
    readonly name: string;
    readonly clientId: string;
  }[],
  clients: readonly { readonly id: string; readonly name: string }[],
): readonly QuickAddProject[] {
  const clientNames = new Map(clients.map((client) => [client.id, client.name]));
  return projects.map((project) => ({
    id: project.id,
    name: project.name,
    clientName: clientNames.get(project.clientId) ?? "",
  }));
}

/** Parse a sentence with the shared core parser and the user's clock, zone and workspace. */
export function parseQuickAddInput(input: string, context: QuickAddContext): QuickAddDraft {
  const options: QuickAddOptions = {
    now: context.now,
    timeZone: context.timeZone,
    locale: quickAddParserLocale(context.locale),
    projects: context.projects,
    tags: context.tags,
  };
  return parseQuickAdd(input, options);
}

/** True when the draft cannot be saved until the user fixes the input. */
export function hasQuickAddErrors(draft: QuickAddDraft): boolean {
  return draft.issues.some((issue) => issue.severity === "error");
}

/**
 * Turn a parsed draft into UTC start and end instants. A time range keeps its own instants; a
 * duration-only sentence starts at 09:00 local time on the parsed date.
 */
export function buildQuickAddEntry(
  draft: QuickAddDraft,
  timeZone: string,
): QuickAddEntryPlan | null {
  if (draft.start !== undefined && draft.end !== undefined) {
    const durationSeconds =
      draft.durationSeconds ?? epochSeconds(draft.end) - epochSeconds(draft.start);
    return { startedAt: draft.start, endedAt: draft.end, durationSeconds };
  }
  if (draft.durationSeconds === undefined || draft.durationSeconds <= 0n) return null;
  const startedAt = zonedDateTimeToInstant(draft.date, QUICK_ADD_DEFAULT_START_MINUTES, timeZone);
  const endedAt = instantFromEpochSeconds(epochSeconds(startedAt) + draft.durationSeconds);
  return { startedAt, endedAt, durationSeconds: draft.durationSeconds };
}

/** Which parsed tags already exist as workspace tags and which names must be created. */
export interface QuickAddTagPlan {
  readonly existingIds: readonly string[];
  readonly missingNames: readonly string[];
}

export function planQuickAddTags(
  draftTags: readonly string[],
  existingTags: readonly { readonly id: string; readonly name: string }[],
): QuickAddTagPlan {
  const idsByName = new Map(existingTags.map((tag) => [tag.name.toLowerCase(), tag.id]));
  const existingIds: string[] = [];
  const missingNames: string[] = [];
  const seenMissing = new Set<string>();
  for (const name of draftTags) {
    const key = name.toLowerCase();
    const id = idsByName.get(key);
    if (id === undefined) {
      if (!seenMissing.has(key)) {
        seenMissing.add(key);
        missingNames.push(name);
      }
    } else if (!existingIds.includes(id)) {
      existingIds.push(id);
    }
  }
  return { existingIds, missingNames };
}
