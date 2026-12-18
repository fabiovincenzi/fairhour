import * as z from "zod";

import type { RunningTimer } from "../tray/model";

/** The smallest configurable idle threshold: one minute. */
export const MIN_IDLE_THRESHOLD_SECONDS = 60;

/** The largest configurable idle threshold: eight hours. */
export const MAX_IDLE_THRESHOLD_SECONDS = 8 * 60 * 60;

/** The default threshold from the issue: ask after twelve minutes of inactivity. */
export const DEFAULT_IDLE_THRESHOLD_SECONDS = 12 * 60;

/** The idle threshold the user can change, stored on this device only. */
export const idleSettingsSchema = z.strictObject({
  thresholdSeconds: z
    .number()
    .int()
    .min(MIN_IDLE_THRESHOLD_SECONDS)
    .max(MAX_IDLE_THRESHOLD_SECONDS),
});

export type IdleSettings = z.infer<typeof idleSettingsSchema>;

/** Seconds since the last keyboard or mouse input, or `null` when the platform cannot tell. */
export const idleSecondsSchema = z
  .number()
  .int()
  .min(0)
  .max(365 * 24 * 60 * 60)
  .nullable();

/** The default settings: a twelve-minute threshold. */
export function createDefaultIdleSettings(): IdleSettings {
  return { thresholdSeconds: DEFAULT_IDLE_THRESHOLD_SECONDS };
}

/** Where the controller gets the system idle time: the Tauri backend, or a fake in tests. */
export interface IdleSource {
  idleSeconds(): Promise<number | null>;
}

/** The server operations idle detection needs: the running entry and trimming it. */
export interface IdleApi {
  runningTimer(): Promise<RunningTimer | null>;
  stop(entryId: string, endedAt: string): Promise<void>;
}

/**
 * Turns a poll into the moment the idle period started. Invalid timestamps or a negative idle time
 * yield `null` instead of a made-up date.
 */
export function idleStartFromSample(now: string, idleSeconds: number): string | null {
  const nowMilliseconds = Date.parse(now);
  if (!Number.isFinite(nowMilliseconds) || !Number.isFinite(idleSeconds) || idleSeconds < 0) {
    return null;
  }
  return new Date(nowMilliseconds - Math.floor(idleSeconds) * 1000).toISOString();
}

/**
 * The idle start can fall before the running entry began (for example when a timer was started
 * remotely). The entry must never start after it ends, so the later of the two wins.
 */
export function clampIdleStart(entryStartedAt: string, idleStartedAt: string): string {
  const entry = Date.parse(entryStartedAt);
  const idle = Date.parse(idleStartedAt);
  if (!Number.isFinite(entry)) return idleStartedAt;
  if (!Number.isFinite(idle)) return entryStartedAt;
  return idle < entry ? entryStartedAt : idleStartedAt;
}

/** Whole seconds between two timestamps, never negative and zero for invalid input. */
export function idleDurationSeconds(startedAt: string, endedAt: string): number {
  const start = Date.parse(startedAt);
  const end = Date.parse(endedAt);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return 0;
  return Math.floor((end - start) / 1000);
}

/** A short, human-readable idle duration such as `12 min`, rounded to the nearest minute. */
export function formatIdleDuration(seconds: number): string {
  const safe = Number.isFinite(seconds) && seconds > 0 ? seconds : 0;
  const minutes = Math.max(0, Math.round(safe / 60));
  return `${minutes.toString()} min`;
}
