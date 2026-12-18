import type { Locale } from "../i18n/messages";
import type { Credentials } from "../lib/auth/credentials";
import { createApiClient } from "../lib/api/client";
import { createTrayApi } from "./api";
import { createTauriTrayBridge } from "./bridge";
import type { TauriTrayTarget } from "./bridge";
import { createTrayController } from "./controller";
import type { TrayController } from "./controller";
import { trayMessages } from "./messages";

/** The tray exists only inside the Tauri WebView; a plain browser or the tests get no controller. */
export function isTrayAvailable(
  target: TauriTrayTarget = globalThis as unknown as TauriTrayTarget,
): boolean {
  return target.__TAURI_INTERNALS__ !== undefined;
}

/** Builds the tray controller for the signed-in server and the current locale. */
export function createDefaultTrayController(
  credentials: Credentials,
  locale: Locale,
  target: TauriTrayTarget = globalThis as unknown as TauriTrayTarget,
): TrayController | null {
  if (!isTrayAvailable(target)) return null;
  const client = createApiClient(credentials);
  return createTrayController({
    api: createTrayApi(client),
    bridge: createTauriTrayBridge(target),
    messages: trayMessages[locale],
  });
}
