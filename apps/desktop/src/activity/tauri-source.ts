import { frontmostAppSchema } from "./model";
import type { ActivitySource } from "./recorder";

interface TauriInternals {
  invoke(command: string, args?: Record<string, unknown>): Promise<unknown>;
}

interface TauriTarget {
  readonly __TAURI_INTERNALS__?: TauriInternals;
}

const ACTIVITY_COMMAND = "activity_frontmost_app";

/**
 * Reads the frontmost app through a Tauri command. Outside the Tauri WebView (tests, a plain
 * browser) it reports no app, so nothing is recorded.
 */
export function createTauriActivitySource(
  target: TauriTarget = globalThis as unknown as TauriTarget,
): ActivitySource {
  return {
    async frontmost() {
      const internals = target.__TAURI_INTERNALS__;
      if (internals === undefined) return null;
      try {
        const result: unknown = await internals.invoke(ACTIVITY_COMMAND);
        const parsed = frontmostAppSchema.safeParse(result);
        return parsed.success ? parsed.data : null;
      } catch {
        return null;
      }
    },
  };
}
