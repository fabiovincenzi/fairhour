"use client";

import { Button } from "@fairhour/ui";

export interface UndoNoticeProps {
  readonly message: string;
  readonly actionLabel: string;
  readonly dismissLabel: string;
  readonly pending?: boolean;
  readonly onAction: () => void;
  readonly onDismiss: () => void;
}

/** A status banner with an undo action for an archive or delete. */
export function UndoNotice({
  message,
  actionLabel,
  dismissLabel,
  pending = false,
  onAction,
  onDismiss,
}: UndoNoticeProps) {
  return (
    <div
      role="status"
      className="fixed inset-x-4 bottom-4 z-50 mx-auto flex max-w-md flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-card p-4 text-card-foreground shadow-lg sm:left-auto sm:right-4 sm:mx-0"
    >
      <p className="text-sm">{message}</p>
      <div className="flex items-center gap-2">
        <Button type="button" size="sm" disabled={pending} onClick={onAction}>
          {actionLabel}
        </Button>
        <Button type="button" size="sm" variant="outline" onClick={onDismiss}>
          {dismissLabel}
        </Button>
      </div>
    </div>
  );
}
