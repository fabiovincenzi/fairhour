import type { Locale } from "../i18n/messages";
import type { Credentials } from "../lib/auth/credentials";
import { createApiClient } from "../lib/api/client";
import { createTrayApi } from "../tray/api";
import { createIdleController } from "./controller";
import type { IdleController } from "./controller";
import { idleMessages } from "./messages";
import type { IdleStorage } from "./store";
import { createTauriIdleSource } from "./tauri-source";
import type { TauriIdleTarget } from "./tauri-source";

/** Idle detection exists only inside the Tauri WebView; a plain browser or the tests get none. */
export function isIdleDetectionAvailable(
  target: TauriIdleTarget = globalThis as unknown as TauriIdleTarget,
): boolean {
  return target.__TAURI_INTERNALS__ !== undefined;
}

/** Builds the idle controller for the signed-in server, the current locale and this device. */
export function createDefaultIdleController(
  credentials: Credentials,
  locale: Locale,
  target: TauriIdleTarget = globalThis as unknown as TauriIdleTarget,
  storage: IdleStorage = window.localStorage,
): IdleController | null {
  if (!isIdleDetectionAvailable(target)) return null;
  const client = createApiClient(credentials);
  return createIdleController({
    api: createTrayApi(client),
    source: createTauriIdleSource(target),
    messages: idleMessages[locale],
    storage,
  });
}
