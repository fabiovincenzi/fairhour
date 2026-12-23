import { idleSecondsSchema } from "./model";
import type { IdleSource } from "./model";

interface TauriInternals {
  invoke(command: string, args?: Record<string, unknown>): Promise<unknown>;
}

export interface TauriIdleTarget {
  readonly __TAURI_INTERNALS__?: TauriInternals;
}

const IDLE_COMMAND = "idle_seconds";

/**
 * Reads the system idle time through a Tauri command. Outside the Tauri WebView (tests, a plain
 * browser) or on an unsupported platform it reports `null`, so no prompt is raised.
 */
export function createTauriIdleSource(
  target: TauriIdleTarget = globalThis as unknown as TauriIdleTarget,
): IdleSource {
  return {
    async idleSeconds() {
      const internals = target.__TAURI_INTERNALS__;
      if (internals === undefined) return null;
      try {
        const result: unknown = await internals.invoke(IDLE_COMMAND);
        const parsed = idleSecondsSchema.safeParse(result);
        return parsed.success ? parsed.data : null;
      } catch {
        return null;
      }
    },
  };
}
