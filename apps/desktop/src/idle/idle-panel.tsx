import {
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  FormField,
  Input,
} from "@fairhour/ui";
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import type { SubmitEvent } from "react";

import type { Locale } from "../i18n/messages";
import type { Credentials } from "../lib/auth/credentials";
import type { IdleController } from "./controller";
import { formatIdlePrompt, idleMessages } from "./messages";
import type { IdleMessages } from "./messages";
import {
  MAX_IDLE_THRESHOLD_SECONDS,
  MIN_IDLE_THRESHOLD_SECONDS,
  formatIdleDuration,
} from "./model";
import { createDefaultIdleController } from "./runtime";

const MIN_THRESHOLD_MINUTES = MIN_IDLE_THRESHOLD_SECONDS / 60;
const MAX_THRESHOLD_MINUTES = MAX_IDLE_THRESHOLD_SECONDS / 60;

export interface IdlePanelProps {
  readonly credentials: Credentials;
  readonly locale: Locale;
  readonly createController?: (credentials: Credentials, locale: Locale) => IdleController | null;
}

function IdlePanelView({
  controller,
  messages,
}: {
  readonly controller: IdleController;
  readonly messages: IdleMessages;
}) {
  const subscribe = useCallback(
    (listener: () => void) => controller.subscribe(listener),
    [controller],
  );
  const getSnapshot = useCallback(() => controller.getState(), [controller]);
  const snapshot = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  const thresholdMinutes = Math.round(snapshot.thresholdSeconds / 60);
  const [draft, setDraft] = useState(() => thresholdMinutes.toString());
  const [validationError, setValidationError] = useState<string | null>(null);
  const [savedStatus, setSavedStatus] = useState<string | null>(null);

  useEffect(() => {
    setDraft(thresholdMinutes.toString());
  }, [thresholdMinutes]);

  function handleSubmit(event: SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    const minutes = Number(draft);
    if (
      !Number.isInteger(minutes) ||
      minutes < MIN_THRESHOLD_MINUTES ||
      minutes > MAX_THRESHOLD_MINUTES
    ) {
      setValidationError(messages.thresholdInvalid);
      setSavedStatus(null);
      return;
    }
    if (!controller.setThresholdSeconds(minutes * 60)) {
      setValidationError(messages.thresholdInvalid);
      setSavedStatus(null);
      return;
    }
    setValidationError(null);
    setSavedStatus(messages.savedStatus);
  }

  const prompt = snapshot.prompt;
  return (
    <Card>
      <CardHeader>
        <h2 className="text-lg font-semibold leading-tight">{messages.title}</h2>
        <CardDescription>{messages.description}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <form className="flex flex-col gap-3" noValidate onSubmit={handleSubmit}>
          <FormField
            label={messages.thresholdLabel}
            description={messages.thresholdDescription}
            {...(validationError === null ? {} : { error: validationError })}
          >
            <Input
              type="number"
              inputMode="numeric"
              min={MIN_THRESHOLD_MINUTES}
              max={MAX_THRESHOLD_MINUTES}
              step={1}
              value={draft}
              onChange={(event) => {
                setDraft(event.target.value);
                setValidationError(null);
                setSavedStatus(null);
              }}
            />
          </FormField>
          <Button type="submit" className="self-start">
            {messages.saveAction}
          </Button>
        </form>
        {savedStatus === null ? null : (
          <p role="status" className="text-sm font-medium">
            {savedStatus}
          </p>
        )}
        {snapshot.error === null ? null : (
          <p role="alert" className="text-sm text-destructive">
            {snapshot.error}
          </p>
        )}
        {prompt === null ? null : (
          <div
            aria-live="assertive"
            className="flex flex-col gap-3 rounded-lg border border-border p-3"
          >
            <h3 className="text-base font-semibold">
              {formatIdlePrompt(messages.promptTemplate, formatIdleDuration(prompt.idleSeconds))}
            </h3>
            <div className="flex flex-wrap gap-2">
              <Button
                onClick={() => {
                  void controller.handleDecision("keep");
                }}
              >
                {messages.keepAction}
              </Button>
              <Button
                variant="outline"
                onClick={() => {
                  void controller.handleDecision("discard");
                }}
              >
                {messages.discardAction}
              </Button>
            </div>
          </div>
        )}
        {snapshot.notice === null ? null : (
          <p role="status" className="text-sm font-medium">
            {snapshot.notice}
          </p>
        )}
      </CardContent>
    </Card>
  );
}

/**
 * Mounts idle detection for a signed-in server. It shows the configurable threshold and, after an
 * idle period, asks whether to keep the idle time or trim the running entry at its start.
 */
export function IdlePanel({
  credentials,
  locale,
  createController = createDefaultIdleController,
}: IdlePanelProps) {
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
  return <IdlePanelView controller={controller} messages={idleMessages[locale]} />;
}
