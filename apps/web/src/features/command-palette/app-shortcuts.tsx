"use client";

import { useEffect, useState } from "react";

import { CommandPalette } from "./command-palette";
import { shortcutForEvent } from "./shortcuts";
import { ShortcutsDialog } from "./shortcuts-dialog";
import { QuickAddDialog } from "../quick-add/quick-add-dialog";
import { useTimer } from "../timer/use-timer";

/**
 * Global keyboard shortcuts and the dialogs they open. Mounted once in the app shell:
 * `Ctrl`/`Cmd`+`K` opens the palette, `s` toggles the timer, `n` opens quick add and `?` lists
 * every shortcut.
 */
export function AppShortcuts() {
  const timer = useTimer();
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);

  const running = timer.entry !== null && timer.entry.endedAt === null;
  const modalOpen = paletteOpen || quickAddOpen || shortcutsOpen;

  function toggleTimer(): void {
    if (running) {
      timer.stop();
    } else {
      timer.start();
    }
  }

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent): void {
      const action = shortcutForEvent(event);
      if (action === null) return;

      if (action === "open-palette") {
        event.preventDefault();
        setPaletteOpen((open) => !open);
        return;
      }

      if (modalOpen) return;

      if (action === "toggle-timer") {
        event.preventDefault();
        if (running) {
          timer.stop();
        } else {
          timer.start();
        }
        return;
      }

      if (action === "new-entry") {
        event.preventDefault();
        setQuickAddOpen(true);
        return;
      }

      event.preventDefault();
      setShortcutsOpen(true);
    }

    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [modalOpen, running, timer]);

  return (
    <>
      <CommandPalette
        open={paletteOpen}
        onOpenChange={setPaletteOpen}
        timerRunning={running}
        onQuickAdd={() => {
          setQuickAddOpen(true);
        }}
        onToggleTimer={toggleTimer}
        onShowShortcuts={() => {
          setShortcutsOpen(true);
        }}
      />
      <QuickAddDialog open={quickAddOpen} onOpenChange={setQuickAddOpen} />
      <ShortcutsDialog open={shortcutsOpen} onOpenChange={setShortcutsOpen} />
    </>
  );
}
