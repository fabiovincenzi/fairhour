import { categorizeApp, isSuggestableCategory, sameApp } from "./model";
import type { ActivitySample, FrontmostApp } from "./model";
import { DEFAULT_MERGE_GAP_SECONDS } from "./suggestions";
import { withActivitySamples } from "./store";
import type { ActivityState } from "./store";

/** Where the recorder gets the frontmost app: the Tauri backend, or a fake in tests. */
export interface ActivitySource {
  frontmost(): Promise<FrontmostApp | null>;
}

export interface RecordOptions {
  readonly mergeGapSeconds?: number;
}

function closeLastSample(state: ActivityState, at: string, atMilliseconds: number): ActivityState {
  const samples = state.samples;
  const last = samples[samples.length - 1];
  if (last === undefined) return state;
  const lastEnd = Date.parse(last.endedAt);
  if (!Number.isFinite(lastEnd) || atMilliseconds <= lastEnd) return state;
  const closed: ActivitySample = { ...last, endedAt: at };
  return { ...state, samples: [...samples.slice(0, -1), closed] };
}

/**
 * Records one poll of the frontmost app into the local log. When collection is off, or the app is
 * not a recognised work app, nothing is stored beyond closing the previous range.
 */
export function recordFrontmost(
  state: ActivityState,
  app: FrontmostApp | null,
  at: string,
  options: RecordOptions = {},
): ActivityState {
  if (!state.enabled) return state;
  const atMilliseconds = Date.parse(at);
  if (!Number.isFinite(atMilliseconds)) return state;

  if (app === null) return closeLastSample(state, at, atMilliseconds);

  const category = categorizeApp(app);
  if (!isSuggestableCategory(category)) {
    return closeLastSample(state, at, atMilliseconds);
  }

  const samples = state.samples;
  const last = samples[samples.length - 1];
  const lastEnd = last === undefined ? Number.NaN : Date.parse(last.endedAt);
  if (Number.isFinite(lastEnd) && atMilliseconds < lastEnd) return state;
  if (last !== undefined && sameApp(last.app, app) && last.category === category) {
    const mergeGapMs = (options.mergeGapSeconds ?? DEFAULT_MERGE_GAP_SECONDS) * 1000;
    if (
      Number.isFinite(lastEnd) &&
      atMilliseconds >= lastEnd &&
      atMilliseconds - lastEnd <= mergeGapMs
    ) {
      if (atMilliseconds === lastEnd) return state;
      const extended: ActivitySample = { ...last, endedAt: at };
      return { ...state, samples: [...samples.slice(0, -1), extended] };
    }
  }

  const sample: ActivitySample = {
    app,
    category,
    startedAt: at,
    endedAt: at,
  };
  return withActivitySamples(state, [...samples, sample]);
}
