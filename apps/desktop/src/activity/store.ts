import * as z from "zod";

import { activitySampleSchema } from "./model";
import type { ActivitySample } from "./model";

/** The local storage key for activity data; bump the version when the shape changes. */
export const ACTIVITY_STORAGE_KEY = "fairhour.desktop.activity.v1";

/** Keep the activity log bounded so it never grows without limit on the device. */
export const MAX_ACTIVITY_SAMPLES = 1000;

export const activityStateSchema = z.strictObject({
  enabled: z.boolean(),
  samples: z.array(activitySampleSchema).max(MAX_ACTIVITY_SAMPLES),
});

export type ActivityState = z.infer<typeof activityStateSchema>;

/** The subset of the Web Storage API the activity store needs. */
export interface ActivityStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/** Activity suggestions are off by default and start with no local history. */
export function createEmptyActivityState(): ActivityState {
  return { enabled: false, samples: [] };
}

/** Reads and validates the local activity log; corrupt or outdated entries are removed. */
export function readActivityState(storage: ActivityStorage): ActivityState {
  const raw = storage.getItem(ACTIVITY_STORAGE_KEY);
  if (raw === null) return createEmptyActivityState();
  try {
    return activityStateSchema.parse(JSON.parse(raw));
  } catch {
    storage.removeItem(ACTIVITY_STORAGE_KEY);
    return createEmptyActivityState();
  }
}

/** Validates and saves the activity log on this device. */
export function writeActivityState(storage: ActivityStorage, state: ActivityState): void {
  storage.setItem(ACTIVITY_STORAGE_KEY, JSON.stringify(activityStateSchema.parse(state)));
}

/** Turns collection on or off, keeping the existing local history until the user wipes it. */
export function setActivityEnabled(storage: ActivityStorage, enabled: boolean): ActivityState {
  const next: ActivityState = { ...readActivityState(storage), enabled };
  writeActivityState(storage, next);
  return next;
}

/** The one-click wipe: deletes every activity sample from this device. */
export function wipeActivityData(storage: ActivityStorage): ActivityState {
  storage.removeItem(ACTIVITY_STORAGE_KEY);
  return createEmptyActivityState();
}

/** Replaces the local sample list, enforcing the same bound as the storage schema. */
export function withActivitySamples(
  state: ActivityState,
  samples: readonly ActivitySample[],
): ActivityState {
  return { ...state, samples: samples.slice(-MAX_ACTIVITY_SAMPLES) };
}
