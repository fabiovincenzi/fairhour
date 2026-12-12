import { useState } from "react";

import { ConnectForm } from "./components/connect-form";
import { ConnectedPanel } from "./components/connected-panel";
import { messages } from "./i18n/messages";
import type { Locale } from "./i18n/messages";
import { clearCredentials, readCredentials, writeCredentials } from "./lib/auth/credentials";
import type { Credentials, CredentialsStorage } from "./lib/auth/credentials";
import { resolveTimeZone } from "./lib/quick-add/preview";
import { TrayTimer } from "./tray/tray-timer";

export interface AppProps {
  readonly locale: Locale;
  readonly storage?: CredentialsStorage;
  readonly now?: string;
  readonly timeZone?: string;
}

function currentTimeZone(): string {
  return resolveTimeZone(Intl.DateTimeFormat().resolvedOptions().timeZone);
}

/** The desktop shell: connect to a server, then show the signed-in placeholder. */
export function App({
  locale,
  storage = window.localStorage,
  now = new Date().toISOString(),
  timeZone = currentTimeZone(),
}: AppProps) {
  const copy = messages[locale];
  const [credentials, setCredentials] = useState<Credentials | null>(() =>
    readCredentials(storage),
  );

  function handleConnect(next: Credentials) {
    writeCredentials(storage, next);
    setCredentials(next);
  }

  function handleDisconnect() {
    clearCredentials(storage);
    setCredentials(null);
  }

  return (
    <main className="min-h-screen bg-background px-4 py-8 text-foreground sm:px-6">
      <div className="mx-auto flex w-full max-w-2xl flex-col gap-6">
        <header className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold tracking-tight">{copy.appName}</h1>
          <p className="text-sm text-muted-foreground">{copy.tagline}</p>
        </header>
        {credentials === null ? (
          <ConnectForm messages={copy} onConnect={handleConnect} />
        ) : (
          <>
            <TrayTimer credentials={credentials} locale={locale} />
            <ConnectedPanel
              credentials={credentials}
              messages={copy}
              locale={locale}
              now={now}
              timeZone={timeZone}
              onDisconnect={handleDisconnect}
            />
          </>
        )}
      </div>
    </main>
  );
}
