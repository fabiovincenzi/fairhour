"use client";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  Input,
} from "@fairhour/ui";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { type KeyboardEvent, useEffect, useMemo, useState } from "react";

import { filterPaletteCommands, type PaletteCommand, type PaletteGroup } from "./commands";

const NAVIGATION_ITEMS = [
  { id: "nav-dashboard", href: "/", labelKey: "dashboard" },
  { id: "nav-clients", href: "/clients", labelKey: "clients" },
  { id: "nav-projects", href: "/projects", labelKey: "projects" },
  { id: "nav-entries", href: "/entries", labelKey: "entries" },
  { id: "nav-invoices", href: "/invoices", labelKey: "invoices" },
  { id: "nav-reports", href: "/reports", labelKey: "reports" },
  { id: "nav-settings", href: "/settings", labelKey: "settings" },
] as const;

const GROUPS: readonly PaletteGroup[] = ["navigation", "actions"];

interface PaletteItem extends PaletteCommand {
  readonly run: () => void;
}

export interface CommandPaletteProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly timerRunning: boolean;
  readonly onQuickAdd: () => void;
  readonly onToggleTimer: () => void;
  readonly onShowShortcuts: () => void;
}

/** The `⌘K`/`Ctrl+K` command palette for navigating and running actions. */
export function CommandPalette({
  open,
  onOpenChange,
  timerRunning,
  onQuickAdd,
  onToggleTimer,
  onShowShortcuts,
}: CommandPaletteProps) {
  const t = useTranslations("palette");
  const nav = useTranslations("navigation");
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    if (!open) return;
    setQuery("");
    setActiveIndex(0);
  }, [open]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  const commands = useMemo<readonly PaletteItem[]>(() => {
    const items: PaletteItem[] = NAVIGATION_ITEMS.map((item) => ({
      id: item.id,
      group: "navigation",
      label: nav(item.labelKey),
      searchText: item.href,
      run: () => {
        router.push(item.href);
      },
    }));
    items.push(
      {
        id: "action-quick-add",
        group: "actions",
        label: t("actions.quickAdd"),
        shortcut: t("keys.newEntry"),
        run: onQuickAdd,
      },
      {
        id: "action-toggle-timer",
        group: "actions",
        label: timerRunning ? t("actions.stopTimer") : t("actions.startTimer"),
        shortcut: t("keys.timer"),
        run: onToggleTimer,
      },
      {
        id: "action-shortcuts",
        group: "actions",
        label: t("actions.shortcuts"),
        shortcut: t("keys.help"),
        run: onShowShortcuts,
      },
    );
    return items;
  }, [nav, onQuickAdd, onShowShortcuts, onToggleTimer, t, timerRunning, router]);

  const filtered = useMemo(() => filterPaletteCommands(commands, query), [commands, query]);

  function select(item: PaletteItem): void {
    onOpenChange(false);
    item.run();
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>): void {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      if (filtered.length === 0) return;
      setActiveIndex((current) => (current + 1) % filtered.length);
      return;
    }
    if (event.key === "ArrowUp") {
      event.preventDefault();
      if (filtered.length === 0) return;
      setActiveIndex((current) => (current - 1 + filtered.length) % filtered.length);
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      const item = filtered[activeIndex];
      if (item !== undefined) select(item);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent closeLabel={t("close")} className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{t("title")}</DialogTitle>
          <DialogDescription>{t("description")}</DialogDescription>
        </DialogHeader>

        <Input
          type="search"
          name="commandSearch"
          value={query}
          aria-label={t("searchLabel")}
          placeholder={t("placeholder")}
          autoComplete="off"
          spellCheck={false}
          autoFocus
          onChange={(event) => {
            setQuery(event.target.value);
          }}
          onKeyDown={onKeyDown}
        />

        {filtered.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("empty")}</p>
        ) : (
          <div className="max-h-80 space-y-3 overflow-y-auto">
            {GROUPS.map((group) => {
              const items = filtered.filter((item) => item.group === group);
              if (items.length === 0) return null;
              return (
                <section key={group} aria-label={t(`groups.${group}`)} className="space-y-1">
                  <h3 className="px-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    {t(`groups.${group}`)}
                  </h3>
                  <ul className="space-y-1">
                    {items.map((item) => {
                      const index = filtered.indexOf(item);
                      const active = index === activeIndex;
                      return (
                        <li key={item.id}>
                          <button
                            type="button"
                            aria-label={item.label}
                            aria-current={active ? "true" : undefined}
                            className={`flex w-full items-center justify-between gap-3 rounded-md px-2 py-2 text-left text-sm ${
                              active
                                ? "bg-accent text-accent-foreground"
                                : "hover:bg-muted hover:text-foreground"
                            }`}
                            onMouseEnter={() => {
                              setActiveIndex(index);
                            }}
                            onClick={() => {
                              select(item);
                            }}
                          >
                            <span className="truncate">{item.label}</span>
                            {item.shortcut === undefined ? null : (
                              <kbd className="rounded border border-border px-1.5 py-0.5 text-xs text-muted-foreground">
                                {item.shortcut}
                              </kbd>
                            )}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              );
            })}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
