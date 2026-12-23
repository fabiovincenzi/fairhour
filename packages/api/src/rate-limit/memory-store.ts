import type { RateLimitIncrement, RateLimitStore } from "./types";

interface Entry {
  readonly windowStart: number;
  readonly windowMs: number;
  count: number;
}

export interface MemoryRateLimitStoreOptions {
  /**
   * Upper bound on the number of keys held in memory. When it is reached, expired windows are
   * dropped and then the oldest keys, so a flood of distinct keys cannot exhaust the process.
   */
  readonly maxEntries?: number;
}

export interface MemoryRateLimitStore extends RateLimitStore {
  /** Number of keys currently held (tests and metrics). */
  size(): number;
  /** Drop every counter (tests and shutdown). */
  clear(): void;
}

/** Default ceiling on keys; comfortably above the client count of a single instance. */
export const DEFAULT_MAX_ENTRIES = 100_000;

/**
 * Process-local fixed-window counters. This is the default store: it is fast and dependency-free,
 * but each instance counts on its own, so a deployment with several instances must use
 * {@link createPostgresRateLimitStore} instead.
 */
export function createMemoryRateLimitStore({
  maxEntries = DEFAULT_MAX_ENTRIES,
}: MemoryRateLimitStoreOptions = {}): MemoryRateLimitStore {
  const entries = new Map<string, Entry>();

  function prune(now: number): void {
    if (entries.size < maxEntries) return;

    for (const [key, entry] of entries) {
      if (entry.windowStart + entry.windowMs <= now) entries.delete(key);
    }

    // An attacker can create keys faster than their windows expire. Evicting the oldest entry
    // keeps the map bounded; the important buckets still get their own counters.
    while (entries.size >= maxEntries) {
      const oldest = entries.keys().next();
      if (oldest.done === true) break;
      entries.delete(oldest.value);
    }
  }

  return {
    increment({ key, windowStart, windowMs, now }: RateLimitIncrement): Promise<number> {
      const existing = entries.get(key);
      if (existing !== undefined) {
        if (existing.windowStart === windowStart) {
          existing.count += 1;
          return Promise.resolve(existing.count);
        }
        entries.delete(key);
      }

      prune(now);
      entries.set(key, { windowStart, windowMs, count: 1 });
      return Promise.resolve(1);
    },
    size: () => entries.size,
    clear: () => {
      entries.clear();
    },
  };
}
