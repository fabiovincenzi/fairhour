import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  DurationText,
  FormField,
  Switch,
} from "@fairhour/ui";
import { useEffect, useRef, useState } from "react";

import type { Locale } from "../i18n/messages";
import { activityMessages } from "./messages";
import type { ActivityMessages } from "./messages";
import type { ActivityCategory, ActivitySuggestion } from "./model";
import { recordFrontmost } from "./recorder";
import type { ActivitySource } from "./recorder";
import {
  readActivityState,
  setActivityEnabled,
  wipeActivityData,
  writeActivityState,
} from "./store";
import type { ActivityState, ActivityStorage } from "./store";
import { buildSuggestions } from "./suggestions";
import { createTauriActivitySource } from "./tauri-source";

const systemNow = (): string => new Date().toISOString();
const defaultSource = createTauriActivitySource();

export interface ActivityPanelProps {
  readonly locale: Locale;
  readonly storage?: ActivityStorage;
  readonly source?: ActivitySource;
  readonly now?: () => string;
  readonly intervalMs?: number;
  readonly onConfirmSuggestion?: (suggestion: ActivitySuggestion) => void;
}

function categoryLabels(messages: ActivityMessages): Record<ActivityCategory, string> {
  return {
    ide: messages.categoryIde,
    design: messages.categoryDesign,
    video: messages.categoryVideo,
    other: messages.categoryOther,
  };
}

function withoutSuggestion(state: ActivityState, suggestion: ActivitySuggestion): ActivityState {
  const start = Date.parse(suggestion.startedAt);
  const end = Date.parse(suggestion.endedAt);
  return {
    ...state,
    samples: state.samples.filter(
      (sample) => !(Date.parse(sample.startedAt) >= start && Date.parse(sample.endedAt) <= end),
    ),
  };
}

/**
 * Opt-in activity suggestions: a local-only log of the frontmost work app, turned into time
 * entries the user can confirm or dismiss, with a one-click wipe.
 */
export function ActivityPanel({
  locale,
  storage = window.localStorage,
  source = defaultSource,
  now = systemNow,
  intervalMs = 60_000,
  onConfirmSuggestion,
}: ActivityPanelProps) {
  const messages = activityMessages[locale];
  const [state, setState] = useState<ActivityState>(() => readActivityState(storage));
  const stateRef = useRef(state);
  const [status, setStatus] = useState<string | null>(null);
  const labels = categoryLabels(messages);
  const suggestions = buildSuggestions(state.samples);

  function commit(next: ActivityState) {
    stateRef.current = next;
    setState(next);
    writeActivityState(storage, next);
  }

  useEffect(() => {
    if (!state.enabled) return;
    let active = true;
    let running = false;

    async function poll() {
      if (running) return;
      running = true;
      try {
        const app = await source.frontmost();
        if (!active) return;
        const next = recordFrontmost(stateRef.current, app, now());
        if (next !== stateRef.current) {
          stateRef.current = next;
          setState(next);
          writeActivityState(storage, next);
        }
      } finally {
        running = false;
      }
    }

    void poll();
    const timer = setInterval(() => {
      void poll();
    }, intervalMs);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [state.enabled, source, storage, now, intervalMs]);

  function handleToggle(enabled: boolean) {
    commit(setActivityEnabled(storage, enabled));
    setStatus(null);
  }

  function handleWipe() {
    const next = wipeActivityData(storage);
    stateRef.current = next;
    setState(next);
    setStatus(messages.wipedStatus);
  }

  function handleConfirm(suggestion: ActivitySuggestion) {
    commit(withoutSuggestion(stateRef.current, suggestion));
    onConfirmSuggestion?.(suggestion);
    setStatus(messages.addedStatus);
  }

  function handleDismiss(suggestion: ActivitySuggestion) {
    commit(withoutSuggestion(stateRef.current, suggestion));
    setStatus(messages.dismissedStatus);
  }

  return (
    <Card>
      <CardHeader>
        <h2 className="text-lg font-semibold leading-tight">{messages.title}</h2>
        <CardDescription>{messages.description}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <FormField label={messages.toggleLabel} description={messages.toggleDescription}>
          <Switch checked={state.enabled} onCheckedChange={handleToggle} />
        </FormField>
        <p className="text-sm text-muted-foreground">{messages.privacyNotice}</p>
        {state.enabled ? (
          <p role="status" className="text-sm text-muted-foreground">
            {messages.collecting}
          </p>
        ) : null}
        {status === null ? null : (
          <p role="status" className="text-sm font-medium">
            {status}
          </p>
        )}
        <div className="flex flex-col gap-3">
          <h3 className="text-base font-semibold">{messages.suggestionsTitle}</h3>
          {suggestions.length === 0 ? (
            <p className="text-sm text-muted-foreground">{messages.empty}</p>
          ) : (
            <ul className="flex flex-col gap-3">
              {suggestions.map((suggestion) => (
                <li
                  key={suggestion.id}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border p-3"
                >
                  <div className="flex flex-col gap-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">{suggestion.app.name}</span>
                      <Badge variant="secondary">{labels[suggestion.category]}</Badge>
                    </div>
                    <span className="flex items-center gap-2 text-sm text-muted-foreground">
                      <span>{messages.durationLabel}</span>
                      <DurationText seconds={BigInt(suggestion.durationSeconds)} />
                    </span>
                  </div>
                  <div className="flex gap-2">
                    <Button
                      size="sm"
                      onClick={() => {
                        handleConfirm(suggestion);
                      }}
                    >
                      {messages.addAction}
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        handleDismiss(suggestion);
                      }}
                    >
                      {messages.dismissAction}
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
        <Button
          variant="destructive"
          className="self-start"
          onClick={handleWipe}
          disabled={!state.enabled && state.samples.length === 0}
        >
          {messages.wipeAction}
        </Button>
      </CardContent>
    </Card>
  );
}
