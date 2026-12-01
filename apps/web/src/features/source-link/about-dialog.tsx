"use client";

import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@fairhour/ui";

import { SourceLink } from "./source-link";

export interface AboutDialogProps {
  readonly sourceUrl: string;
  readonly sourceLabel: string;
  readonly triggerLabel: string;
  readonly title: string;
  readonly description: string;
  readonly versionLabel: string;
  readonly closeLabel: string;
}

/**
 * The about dialog. It repeats the source code link so that a user who only opens the dialog still
 * gets the corresponding source required by AGPL-3.0 section 13.
 */
export function AboutDialog({
  sourceUrl,
  sourceLabel,
  triggerLabel,
  title,
  description,
  versionLabel,
  closeLabel,
}: AboutDialogProps) {
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="link" size="sm">
          {triggerLabel}
        </Button>
      </DialogTrigger>
      <DialogContent closeLabel={closeLabel}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <p className="text-sm text-muted-foreground">{versionLabel}</p>
        <SourceLink href={sourceUrl} label={sourceLabel} />
      </DialogContent>
    </Dialog>
  );
}
