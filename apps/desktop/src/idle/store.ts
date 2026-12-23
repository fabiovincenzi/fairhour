import { createDefaultIdleSettings, idleSettingsSchema } from "./model";
import type { IdleSettings } from "./model";

/** The local storage key for idle detection settings; bump the version when the shape changes. */
export const IDLE_STORAGE_KEY = "fairhour.desktop.idle.v1";

/** The subset of the Web Storage API the idle settings store needs. */
export interface IdleStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/** Reads the idle threshold; corrupt or outdated entries fall back to the twelve-minute default. */
export function readIdleSettings(storage: IdleStorage): IdleSettings {
  const raw = storage.getItem(IDLE_STORAGE_KEY);
  if (raw === null) return createDefaultIdleSettings();
  try {
    return idleSettingsSchema.parse(JSON.parse(raw));
  } catch {
    storage.removeItem(IDLE_STORAGE_KEY);
    return createDefaultIdleSettings();
  }
}

/** Validates and saves the idle threshold on this device. */
export function writeIdleSettings(storage: IdleStorage, settings: IdleSettings): void {
  storage.setItem(IDLE_STORAGE_KEY, JSON.stringify(idleSettingsSchema.parse(settings)));
}
