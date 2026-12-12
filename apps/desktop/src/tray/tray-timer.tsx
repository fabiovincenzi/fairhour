import { useCallback, useEffect, useMemo, useSyncExternalStore } from "react";

import type { Locale } from "../i18n/messages";
import type { Credentials } from "../lib/auth/credentials";
import type { TrayController } from "./controller";
import { createDefaultTrayController } from "./runtime";

export interface TrayTimerProps {
  readonly credentials: Credentials;
  readonly locale: Locale;
  readonly createController?: (credentials: Credentials, locale: Locale) => TrayController | null;
}

function TrayStatus({ controller }: { readonly controller: TrayController }) {
  const subscribe = useCallback(
    (listener: () => void) => controller.subscribe(listener),
    [controller],
  );
  const getSnapshot = useCallback(() => controller.getState(), [controller]);
  const snapshot = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  if (snapshot.error === null) return null;
  return (
    <p role="alert" className="text-sm text-destructive">
      {snapshot.error}
    </p>
  );
}

/**
 * Mounts the tray timer for a signed-in server. It renders nothing except a localized alert when
 * the server cannot be reached; the start/stop controls live in the system tray.
 */
export function TrayTimer({
  credentials,
  locale,
  createController = createDefaultTrayController,
}: TrayTimerProps) {
  const controller = useMemo(
    () => createController(credentials, locale),
    [createController, credentials, locale],
  );

  useEffect(() => {
    if (controller === null) return;
    controller.start();
    return () => {
      controller.stop();
    };
  }, [controller]);

  if (controller === null) return null;
  return <TrayStatus controller={controller} />;
}
