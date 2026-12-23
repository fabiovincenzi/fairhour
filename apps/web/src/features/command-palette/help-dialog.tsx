"use client";

import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@fairhour/ui";
import { useTranslations } from "next-intl";

import { SHORTCUTS } from "./shortcuts";

export interface HelpDialogProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
}

/** The help dialog opened with `?`, listing every global keyboard shortcut from the registry. */
export function HelpDialog({ open, onOpenChange }: HelpDialogProps) {
  const t = useTranslations("palette");

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent closeLabel={t("close")}>
        <DialogHeader>
          <DialogTitle>{t("help.title")}</DialogTitle>
          <DialogDescription>{t("help.description")}</DialogDescription>
        </DialogHeader>
        <dl className="space-y-2">
          {SHORTCUTS.map((shortcut) => (
            <div
              key={shortcut.action}
              className="flex items-center justify-between gap-4 rounded-md border border-border px-3 py-2 text-sm"
            >
              <dt>{t(`help.shortcuts.${shortcut.messageKey}`)}</dt>
              <dd>
                <kbd className="rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-xs">
                  {t(`keys.${shortcut.messageKey}`)}
                </kbd>
              </dd>
            </div>
          ))}
        </dl>
      </DialogContent>
    </Dialog>
  );
}
