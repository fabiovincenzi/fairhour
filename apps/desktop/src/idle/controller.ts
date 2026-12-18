import type { RunningTimer } from "../tray/model";
import type { IdleMessages } from "./messages";
import {
  clampIdleStart,
  idleDurationSeconds,
  idleSettingsSchema,
  idleStartFromSample,
} from "./model";
import type { IdleApi, IdleSource } from "./model";
import { readIdleSettings, writeIdleSettings } from "./store";
import type { IdleStorage } from "./store";

/** The idle period the user has to keep or discard, trimmed to the running entry. */
export interface IdlePrompt {
  readonly entryId: string;
  readonly entryStartedAt: string;
  readonly idleStartedAt: string;
  readonly returnedAt: string;
  readonly idleSeconds: number;
}

/** The observable state of idle detection. */
export interface IdleSnapshot {
  readonly thresholdSeconds: number;
  readonly running: RunningTimer | null;
  readonly prompt: IdlePrompt | null;
  readonly error: string | null;
  readonly notice: string | null;
}

export type IdleDecision = "keep" | "discard";

export interface IdleControllerOptions {
  readonly api: IdleApi;
  readonly source: IdleSource;
  readonly messages: IdleMessages;
  readonly storage: IdleStorage;
  readonly now?: () => string;
  readonly intervalMs?: number;
}

/** Watches the system idle time while a timer runs and lets the user keep or discard the gap. */
export interface IdleController {
  /** Starts polling the idle time and the running timer. */
  start(): void;
  stop(): void;
  getState(): IdleSnapshot;
  subscribe(listener: () => void): () => void;
  /** Changes and persists the idle threshold; returns false for an out-of-range value. */
  setThresholdSeconds(seconds: number): boolean;
  /** Keeps the idle time, or trims the running entry at the start of the idle period. */
  handleDecision(decision: IdleDecision): Promise<void>;
}

interface AwayPeriod {
  readonly startedAt: string;
}

/**
 * Tracks two moments: when the idle time crossed the threshold (the user is away) and when it fell
 * back below it (the user returned). Only the second raises the prompt, so an idle period is
 * reported once, when it is over. The server remains the source of truth for the running entry.
 */
export function createIdleController({
  api,
  source,
  messages,
  storage,
  now = () => new Date().toISOString(),
  intervalMs = 5_000,
}: IdleControllerOptions): IdleController {
  const settings = readIdleSettings(storage);
  let snapshot: IdleSnapshot = {
    thresholdSeconds: settings.thresholdSeconds,
    running: null,
    prompt: null,
    error: null,
    notice: null,
  };
  let away: AwayPeriod | null = null;
  let timer: ReturnType<typeof setInterval> | null = null;
  let polling = false;
  let deciding = false;
  const listeners = new Set<() => void>();

  function update(patch: Partial<IdleSnapshot>): void {
    snapshot = { ...snapshot, ...patch };
    for (const listener of listeners) listener();
  }

  function makePrompt(running: RunningTimer, awayPeriod: AwayPeriod): IdlePrompt | null {
    const idleStartedAt = clampIdleStart(running.startedAt, awayPeriod.startedAt);
    const returnedAt = now();
    const idleSeconds = idleDurationSeconds(idleStartedAt, returnedAt);
    if (idleSeconds < snapshot.thresholdSeconds) return null;
    return {
      entryId: running.entryId,
      entryStartedAt: running.startedAt,
      idleStartedAt,
      returnedAt,
      idleSeconds,
    };
  }

  async function poll(): Promise<void> {
    if (polling || deciding) return;
    polling = true;
    try {
      const [running, idleSeconds] = await Promise.all([api.runningTimer(), source.idleSeconds()]);

      if (running === null) {
        away = null;
        update({ running: null, prompt: null, error: null });
        return;
      }

      if (snapshot.prompt !== null && snapshot.prompt.entryId !== running.entryId) {
        away = null;
        update({ running, prompt: null, notice: null, error: null });
        return;
      }

      if (idleSeconds === null) {
        update({ running, error: null });
        return;
      }

      if (idleSeconds >= snapshot.thresholdSeconds) {
        if (away === null) {
          const startedAt = idleStartFromSample(now(), idleSeconds);
          if (startedAt !== null) away = { startedAt };
        }
        update({ running, error: null });
        return;
      }

      if (away !== null) {
        const prompt = makePrompt(running, away);
        away = null;
        if (prompt === null) update({ running, error: null });
        else update({ running, prompt, error: null, notice: null });
        return;
      }

      update({ running, error: null });
    } catch {
      update({ error: messages.loadFailed });
    } finally {
      polling = false;
    }
  }

  return {
    start() {
      if (timer !== null) return;
      void poll();
      timer = setInterval(() => {
        void poll();
      }, intervalMs);
    },
    stop() {
      if (timer !== null) clearInterval(timer);
      timer = null;
    },
    getState() {
      return snapshot;
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    setThresholdSeconds(seconds) {
      const parsed = idleSettingsSchema.safeParse({ thresholdSeconds: seconds });
      if (!parsed.success) return false;
      writeIdleSettings(storage, parsed.data);
      update({ thresholdSeconds: parsed.data.thresholdSeconds });
      return true;
    },
    async handleDecision(decision) {
      if (deciding) return;
      const prompt = snapshot.prompt;
      if (prompt === null) return;
      if (decision === "keep") {
        away = null;
        update({ prompt: null, notice: messages.keptStatus, error: null });
        return;
      }
      deciding = true;
      try {
        await api.stop(prompt.entryId, prompt.idleStartedAt);
        away = null;
        update({
          running: null,
          prompt: null,
          notice: messages.discardedStatus,
          error: null,
        });
      } catch {
        update({ error: messages.trimFailed });
      } finally {
        deciding = false;
      }
    },
  };
}
