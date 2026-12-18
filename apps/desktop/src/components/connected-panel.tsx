import { Button, Card, CardContent, CardHeader } from "@fairhour/ui";

import { ActivityPanel } from "../activity/activity-panel";
import { IdlePanel } from "../idle/idle-panel";
import type { Locale, Messages } from "../i18n/messages";
import type { Credentials } from "../lib/auth/credentials";
import { QuickAddPreview } from "./quick-add-preview";

interface ConnectedPanelProps {
  readonly credentials: Credentials;
  readonly messages: Messages;
  readonly locale: Locale;
  readonly now: string;
  readonly timeZone: string;
  readonly onDisconnect: () => void;
}

/** The signed-in shell: the server it is connected to and a quick-add preview. */
export function ConnectedPanel({
  credentials,
  messages,
  locale,
  now,
  timeZone,
  onDisconnect,
}: ConnectedPanelProps) {
  return (
    <div className="flex flex-col gap-6">
      <Card>
        <CardHeader>
          <h2 className="text-lg font-semibold leading-tight">{messages.connectedTitle}</h2>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[auto_1fr]">
            <dt className="font-medium">{messages.serverValueLabel}</dt>
            <dd className="break-all text-muted-foreground">{credentials.serverUrl}</dd>
            <dt className="font-medium">{messages.authValueLabel}</dt>
            <dd className="text-muted-foreground">{messages.authValue}</dd>
          </dl>
          <Button variant="outline" className="self-start" onClick={onDisconnect}>
            {messages.disconnectAction}
          </Button>
        </CardContent>
      </Card>
      <QuickAddPreview messages={messages} locale={locale} now={now} timeZone={timeZone} />
      <ActivityPanel locale={locale} />
      <IdlePanel credentials={credentials} locale={locale} />
    </div>
  );
}
