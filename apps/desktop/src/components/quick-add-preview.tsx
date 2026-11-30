import {
  Badge,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  DurationText,
  FormField,
  Input,
} from "@fairhour/ui";
import { useState } from "react";

import type { Locale, Messages } from "../i18n/messages";
import { previewQuickAdd } from "../lib/quick-add/preview";

interface QuickAddPreviewProps {
  readonly messages: Messages;
  readonly locale: Locale;
  readonly now: string;
  readonly timeZone: string;
}

/** A small proof that the desktop UI reuses the shared core parser and design system. */
export function QuickAddPreview({ messages, locale, now, timeZone }: QuickAddPreviewProps) {
  const [input, setInput] = useState("");
  const draft = input.trim() === "" ? null : previewQuickAdd(input, { now, timeZone, locale });
  const confidence = draft?.confidence;
  const confidenceLabel =
    confidence === "high"
      ? messages.confidenceHigh
      : confidence === "medium"
        ? messages.confidenceMedium
        : messages.confidenceLow;
  const confidenceVariant =
    confidence === "high" ? "success" : confidence === "medium" ? "warning" : "danger";

  return (
    <Card>
      <CardHeader>
        <h2 className="text-lg font-semibold leading-tight">{messages.quickAddTitle}</h2>
        <CardDescription>{messages.quickAddDescription}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <FormField label={messages.quickAddInputLabel}>
          <Input
            name="quickAdd"
            type="text"
            spellCheck={false}
            placeholder={messages.quickAddPlaceholder}
            value={input}
            onChange={(event) => {
              setInput(event.target.value);
            }}
          />
        </FormField>
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <span className="font-medium">{messages.quickAddDurationLabel}</span>
          {draft?.durationSeconds === undefined ? (
            <span className="text-muted-foreground">{messages.quickAddEmpty}</span>
          ) : (
            <DurationText seconds={draft.durationSeconds} showSeconds />
          )}
          {draft === null ? null : (
            <span className="flex items-center gap-2">
              <span className="text-muted-foreground">{messages.quickAddConfidenceLabel}</span>
              <Badge variant={confidenceVariant}>{confidenceLabel}</Badge>
            </span>
          )}
        </div>
        {draft?.description === undefined || draft.description === "" ? null : (
          <p className="text-sm text-muted-foreground">{draft.description}</p>
        )}
      </CardContent>
    </Card>
  );
}
