import { splitByLocalDay } from "@fairhour/core";

import { localDateOfInstant, localMinutesOfInstant } from "./time";
import type { EntryDto } from "./types";

export const MINUTES_PER_DAY = 1440;
export const SNAP_MINUTES = 15;
export const HOUR_HEIGHT = 60;
export const DAY_HEIGHT = 24 * HOUR_HEIGHT;

export interface CalendarSegment {
  readonly key: string;
  readonly entry: EntryDto;
  readonly date: string;
  readonly startMinutes: number;
  readonly endMinutes: number;
  readonly isStart: boolean;
  readonly isEnd: boolean;
}

/** Snap a minute offset to the calendar grid, clamped to one local day. */
export function snapMinutes(minutes: number): number {
  const clamped = Math.min(Math.max(minutes, 0), MINUTES_PER_DAY);
  return Math.round(clamped / SNAP_MINUTES) * SNAP_MINUTES;
}

/** Translate a pointer offset inside a day column to a snapped minute of the day. */
export function minutesFromPointer(offsetY: number, columnHeight: number): number {
  if (columnHeight <= 0) return 0;
  const ratio = Math.min(Math.max(offsetY / columnHeight, 0), 1);
  return snapMinutes(ratio * MINUTES_PER_DAY);
}

/** Split each entry into per-day segments inside the visible week. */
export function buildCalendarSegments(
  entries: readonly EntryDto[],
  dates: readonly string[],
  timeZone: string,
  now: string,
): readonly CalendarSegment[] {
  const visible = new Set(dates);
  const segments: CalendarSegment[] = [];
  for (const entry of entries) {
    const parts = splitByLocalDay({ start: entry.startedAt, end: entry.endedAt }, timeZone, now);
    parts.forEach((part, index) => {
      if (!visible.has(part.date)) return;
      const startMinutes = localMinutesOfInstant(part.start, timeZone);
      const endDate = localDateOfInstant(part.end, timeZone);
      const endMinutes =
        endDate === part.date ? localMinutesOfInstant(part.end, timeZone) : MINUTES_PER_DAY;
      segments.push({
        key: `${entry.id}:${part.date}`,
        entry,
        date: part.date,
        startMinutes,
        endMinutes: Math.max(endMinutes, startMinutes),
        isStart: index === 0,
        isEnd: index === parts.length - 1,
      });
    });
  }
  return segments.sort((left, right) => {
    if (left.date !== right.date) return left.date < right.date ? -1 : 1;
    if (left.startMinutes !== right.startMinutes) return left.startMinutes - right.startMinutes;
    return left.entry.id < right.entry.id ? -1 : left.entry.id > right.entry.id ? 1 : 0;
  });
}

/** Resize one edge of a segment by a keyboard step, keeping a non-empty interval. */
export function resizeMinutes(
  startMinutes: number,
  endMinutes: number,
  edge: "start" | "end",
  delta: number,
): { readonly startMinutes: number; readonly endMinutes: number } | null {
  if (edge === "start") {
    const nextStart = snapMinutes(startMinutes + delta);
    if (nextStart >= endMinutes) return null;
    return { startMinutes: nextStart, endMinutes };
  }
  const nextEnd = snapMinutes(endMinutes + delta);
  if (nextEnd <= startMinutes) return null;
  return { startMinutes, endMinutes: nextEnd };
}
