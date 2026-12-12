import { trayActionSchema, trayMenuSchema } from "./model";
import type { TrayAction, TrayMenu } from "./model";

interface TauriInternals {
  invoke(command: string, args?: Record<string, unknown>): Promise<unknown>;
}

export interface TauriTrayTarget {
  readonly __TAURI_INTERNALS__?: TauriInternals;
}

/**
 * The native side of the tray: rebuild the menu, set the menubar title and drain the actions the
 * user picked. Outside the Tauri WebView (tests, a plain browser) every call is a no-op.
 */
export interface TrayBridge {
  sync(menu: TrayMenu): Promise<void>;
  setTitle(title: string, tooltip: string): Promise<void>;
  reset(): Promise<void>;
  nextAction(): Promise<TrayAction | null>;
}

/** Talks to the Rust tray commands registered in `src-tauri/src/tray.rs`. */
export function createTauriTrayBridge(
  target: TauriTrayTarget = globalThis as unknown as TauriTrayTarget,
): TrayBridge {
  return {
    async sync(menu) {
      const internals = target.__TAURI_INTERNALS__;
      if (internals === undefined) return;
      try {
        await internals.invoke("tray_sync", { menu: trayMenuSchema.parse(menu) });
      } catch {
        // The tray is unavailable (for example on a platform without a system tray).
      }
    },

    async setTitle(title, tooltip) {
      const internals = target.__TAURI_INTERNALS__;
      if (internals === undefined) return;
      try {
        await internals.invoke("tray_set_title", { title, tooltip });
      } catch {
        // A missing tray must never break the timer itself.
      }
    },

    async reset() {
      const internals = target.__TAURI_INTERNALS__;
      if (internals === undefined) return;
      try {
        await internals.invoke("tray_reset");
      } catch {
        // A missing tray must never break the timer itself.
      }
    },

    async nextAction() {
      const internals = target.__TAURI_INTERNALS__;
      if (internals === undefined) return null;
      try {
        const result: unknown = await internals.invoke("tray_next_action");
        if (result === null) return null;
        const parsed = trayActionSchema.safeParse(result);
        return parsed.success ? parsed.data : null;
      } catch {
        return null;
      }
    },
  };
}
