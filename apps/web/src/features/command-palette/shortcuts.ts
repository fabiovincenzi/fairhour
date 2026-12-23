/** The keyboard actions available anywhere in the signed-in app. */
export type ShortcutAction = "open-palette" | "toggle-timer" | "new-entry" | "show-shortcuts";

/** The parts of a keyboard event the shortcut matcher reads. */
export interface KeyEventLike {
  readonly key: string;
  readonly ctrlKey: boolean;
  readonly metaKey: boolean;
  readonly altKey: boolean;
  readonly shiftKey: boolean;
  readonly repeat: boolean;
  readonly defaultPrevented: boolean;
  readonly isComposing?: boolean;
  readonly target: EventTarget | null;
}

/** The translation keys shared by a shortcut's label under `palette.help.shortcuts` and its key under `palette.keys`. */
export type ShortcutMessageKey = "palette" | "timer" | "newEntry" | "help";

/** A global keyboard shortcut: how it matches events and how the help dialog labels it. */
export interface ShortcutDefinition {
  readonly action: ShortcutAction;
  readonly messageKey: ShortcutMessageKey;
  readonly key: string;
  readonly requiresPrimaryModifier: boolean;
  readonly allowInEditable: boolean;
}

/** The single registry of global shortcuts used by matching and by the `?` help dialog. */
export const SHORTCUTS = [
  {
    action: "open-palette",
    messageKey: "palette",
    key: "k",
    requiresPrimaryModifier: true,
    allowInEditable: true,
  },
  {
    action: "toggle-timer",
    messageKey: "timer",
    key: "s",
    requiresPrimaryModifier: false,
    allowInEditable: false,
  },
  {
    action: "new-entry",
    messageKey: "newEntry",
    key: "n",
    requiresPrimaryModifier: false,
    allowInEditable: false,
  },
  {
    action: "show-shortcuts",
    messageKey: "help",
    key: "?",
    requiresPrimaryModifier: false,
    allowInEditable: false,
  },
] as const satisfies readonly ShortcutDefinition[];

interface EditableElementLike {
  readonly tagName?: unknown;
  readonly isContentEditable?: unknown;
  readonly getAttribute?: unknown;
}

const TEXT_INPUT_TAGS = new Set(["INPUT", "TEXTAREA", "SELECT"]);

/** True when typing a letter would edit text or a form control rather than trigger a shortcut. */
export function isEditableTarget(target: EventTarget | null): boolean {
  if (target === null || typeof target !== "object") return false;
  const element = target as EditableElementLike;
  if (typeof element.tagName === "string" && TEXT_INPUT_TAGS.has(element.tagName.toUpperCase())) {
    return true;
  }
  if (element.isContentEditable === true) return true;
  if (typeof element.getAttribute === "function") {
    const getAttribute = element.getAttribute as (name: string) => string | null;
    if (getAttribute("role") === "textbox") return true;
    const contentEditable = getAttribute("contenteditable");
    if (contentEditable !== null && contentEditable !== "false") return true;
  }
  return false;
}

function matchesShortcut(
  shortcut: ShortcutDefinition,
  event: KeyEventLike,
  primaryModifier: boolean,
  lowerKey: string,
): boolean {
  if (shortcut.key.toLowerCase() !== lowerKey) return false;
  if (shortcut.requiresPrimaryModifier) {
    return primaryModifier && !event.altKey;
  }
  if (primaryModifier || event.altKey || event.repeat) return false;
  if (!shortcut.allowInEditable && isEditableTarget(event.target)) return false;
  if (shortcut.key === "?") return true;
  return !event.shiftKey;
}

/**
 * Map a keydown event to a global shortcut from the registry. `Ctrl`/`Cmd`+`K` works everywhere,
 * including while typing; the single-key shortcuts are ignored in editable fields and on key repeat.
 */
export function shortcutForEvent(event: KeyEventLike): ShortcutAction | null {
  if (event.defaultPrevented || event.isComposing === true) return null;
  const key = event.key;
  if (key === "") return null;

  const primaryModifier = event.ctrlKey || event.metaKey;
  const lowerKey = key.toLowerCase();
  return (
    SHORTCUTS.find((shortcut) => matchesShortcut(shortcut, event, primaryModifier, lowerKey))
      ?.action ?? null
  );
}
