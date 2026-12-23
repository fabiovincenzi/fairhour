import { groupEntries } from "@fairhour/core";

import type { EntryDto } from "./types";

export interface DayGroup {
  readonly date: string;
  readonly entries: readonly EntryDto[];
  readonly seconds: bigint;
}

interface GroupedEntry {
  readonly id: string;
  readonly start: string;
  readonly end: string | null;
}

/**
 * Group entries by the local calendar day they start on in `timeZone`, using the core DST-safe
 * grouping. `days`, when given, restricts the result to those local dates in chronological order.
 */
export function groupEntriesByDay(
  entries: readonly EntryDto[],
  timeZone: string,
  now: string,
  days?: readonly string[],
): readonly DayGroup[] {
  if (entries.length === 0) return [];
  const byId = new Map(entries.map((entry) => [entry.id, entry]));
  const grouped = groupEntries<GroupedEntry>(
    entries.map((entry) => ({
      id: entry.id,
      start: entry.startedAt,
      end: entry.endedAt,
    })),
    { timeZone, period: "day", now, splitAtMidnight: false },
  );
  const allowed = days === undefined ? null : new Set(days);
  const result: DayGroup[] = [];
  for (const group of grouped) {
    if (allowed !== null && !allowed.has(group.key)) continue;
    const dayEntries: EntryDto[] = [];
    for (const slice of group.slices) {
      const entry = byId.get(slice.entry.id);
      if (entry !== undefined) dayEntries.push(entry);
    }
    if (dayEntries.length === 0) continue;
    result.push({ date: group.key, entries: dayEntries, seconds: group.seconds });
  }
  if (days === undefined) return result;
  return [...result].sort((left, right) =>
    left.date < right.date ? -1 : left.date > right.date ? 1 : 0,
  );
}
