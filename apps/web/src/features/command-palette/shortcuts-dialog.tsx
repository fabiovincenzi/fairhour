"use client";

import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@fairhour/ui";
import { useTranslations } from "next-intl";

export interface ShortcutsDialogProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
}

/** The help dialog opened with `?`, listing every global keyboard shortcut. */
export function ShortcutsDialog({ open, onOpenChange }: ShortcutsDialogProps) {
  const t = useTranslations("palette");

  const shortcuts = [
    {
      id: "palette",
      label: t("shortcuts.palette"),
      keys: [t("keys.palette")],
    },
    {
      id: "timer",
      label: t("shortcuts.timer"),
      keys: [t("keys.timer")],
    },
    {
      id: "new-entry",
      label: t("shortcuts.newEntry"),
      keys: [t("keys.newEntry")],
    },
    {
      id: "help",
      label: t("shortcuts.help"),
      keys: [t("keys.help")],
    },
  ] as const;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent closeLabel={t("close")}>
        <DialogHeader>
          <DialogTitle>{t("shortcuts.title")}</DialogTitle>
          <DialogDescription>{t("shortcuts.description")}</DialogDescription>
        </DialogHeader>
        <dl className="space-y-2">
          {shortcuts.map((shortcut) => (
            <div
              key={shortcut.id}
              className="flex items-center justify-between gap-4 rounded-md border border-border px-3 py-2 text-sm"
            >
              <dt>{shortcut.label}</dt>
              <dd>
                <kbd className="rounded border border-border bg-muted px-1.5 py-0.5 font-mono text-xs">
                  {shortcut.keys.join("")}
                </kbd>
              </dd>
            </div>
          ))}
        </dl>
      </DialogContent>
    </Dialog>
  );
}
