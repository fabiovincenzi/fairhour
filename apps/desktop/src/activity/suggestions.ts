import { isSuggestableCategory, sameApp } from "./model";
import type { ActivitySample, ActivitySuggestion } from "./model";

/** Ranges shorter than this are noise, not a time entry to propose. */
export const DEFAULT_MINIMUM_SUGGESTION_SECONDS = 5 * 60;

/** Consecutive samples of the same app closer than this are one visit to that app. */
export const DEFAULT_MERGE_GAP_SECONDS = 2 * 60;

export interface SuggestionOptions {
  readonly minimumSeconds?: number;
  readonly mergeGapSeconds?: number;
}

interface MergedRange {
  readonly app: ActivitySample["app"];
  readonly category: ActivitySample["category"];
  readonly startedAt: string;
  endedAt: string;
}

function epochMilliseconds(value: string): number {
  return Date.parse(value);
}

function suggestionId(range: MergedRange): string {
  return [range.startedAt, range.endedAt, range.category, range.app.name].join(":");
}

/**
 * Builds the time entries to propose from the local activity log. Samples of the same app within
 * the merge gap become one suggestion; anything below the minimum duration is dropped.
 */
export function buildSuggestions(
  samples: readonly ActivitySample[],
  options: SuggestionOptions = {},
): ActivitySuggestion[] {
  const minimumSeconds = options.minimumSeconds ?? DEFAULT_MINIMUM_SUGGESTION_SECONDS;
  const mergeGapMs = (options.mergeGapSeconds ?? DEFAULT_MERGE_GAP_SECONDS) * 1000;
  const sorted = [...samples].sort(
    (left, right) => epochMilliseconds(left.startedAt) - epochMilliseconds(right.startedAt),
  );
  const merged: MergedRange[] = [];

  for (const sample of sorted) {
    if (!isSuggestableCategory(sample.category)) continue;
    const start = epochMilliseconds(sample.startedAt);
    const end = epochMilliseconds(sample.endedAt);
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) continue;

    const last = merged[merged.length - 1];
    if (last !== undefined) {
      const lastEnd = epochMilliseconds(last.endedAt);
      const continuous =
        sameApp(last.app, sample.app) &&
        last.category === sample.category &&
        start >= lastEnd &&
        start - lastEnd <= mergeGapMs;
      if (continuous) {
        if (end > lastEnd) last.endedAt = sample.endedAt;
        continue;
      }
    }

    merged.push({
      app: sample.app,
      category: sample.category,
      startedAt: sample.startedAt,
      endedAt: sample.endedAt,
    });
  }

  return merged.flatMap((range) => {
    const durationSeconds = Math.floor(
      (epochMilliseconds(range.endedAt) - epochMilliseconds(range.startedAt)) / 1000,
    );
    if (durationSeconds < minimumSeconds) return [];
    return [{ id: suggestionId(range), ...range, durationSeconds }];
  });
}
