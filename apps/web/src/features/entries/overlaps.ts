import { findOverlaps } from "@fairhour/core";

import type { EntryDto } from "./types";

export interface EntryOverlap {
  readonly otherId: string;
  readonly overlapSeconds: bigint;
}

export interface OverlapPairSummary {
  readonly firstId: string;
  readonly secondId: string;
  readonly overlapSeconds: bigint;
}

export interface OverlapSummary {
  readonly ids: ReadonlySet<string>;
  readonly pairs: readonly OverlapPairSummary[];
  readonly byEntry: ReadonlyMap<string, readonly EntryOverlap[]>;
}

const EMPTY_OVERLAPS: OverlapSummary = {
  ids: new Set(),
  pairs: [],
  byEntry: new Map(),
};

interface OverlapCandidate {
  readonly id: string;
  readonly start: string;
  readonly end: string | null;
}

/**
 * Find overlapping entries in the list with the core `findOverlaps` sweep. Running entries are
 * measured at `now`; the result marks every entry that takes part in at least one pair.
 */
export function computeOverlaps(entries: readonly EntryDto[], now: string): OverlapSummary {
  if (entries.length < 2) return EMPTY_OVERLAPS;
  const candidates: OverlapCandidate[] = entries.map((entry) => ({
    id: entry.id,
    start: entry.startedAt,
    end: entry.endedAt,
  }));
  const found = findOverlaps(candidates, { now });
  if (found.length === 0) return EMPTY_OVERLAPS;

  const ids = new Set<string>();
  const pairs: OverlapPairSummary[] = [];
  const byEntry = new Map<string, EntryOverlap[]>();

  const add = (id: string, otherId: string, overlapSeconds: bigint): void => {
    ids.add(id);
    const existing = byEntry.get(id);
    if (existing === undefined) byEntry.set(id, [{ otherId, overlapSeconds }]);
    else existing.push({ otherId, overlapSeconds });
  };

  for (const pair of found) {
    ids.add(pair.first.id);
    ids.add(pair.second.id);
    pairs.push({
      firstId: pair.first.id,
      secondId: pair.second.id,
      overlapSeconds: pair.overlapSeconds,
    });
    add(pair.first.id, pair.second.id, pair.overlapSeconds);
    add(pair.second.id, pair.first.id, pair.overlapSeconds);
  }

  return { ids, pairs, byEntry };
}

/** The largest overlap of an entry, used in its warning label. */
export function largestOverlap(overlaps: readonly EntryOverlap[] | undefined): bigint | null {
  if (overlaps === undefined || overlaps.length === 0) return null;
  let largest = 0n;
  for (const overlap of overlaps) {
    if (overlap.overlapSeconds > largest) largest = overlap.overlapSeconds;
  }
  return largest;
}
