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

/**
 * Map a keydown event to a global shortcut. `Ctrl`/`Cmd`+`K` works everywhere, including while
 * typing; the single-key shortcuts are ignored in editable fields and on key repeat.
 */
export function shortcutForEvent(event: KeyEventLike): ShortcutAction | null {
  if (event.defaultPrevented || event.isComposing === true) return null;
  const key = event.key;
  if (key === "") return null;

  if (event.ctrlKey || event.metaKey) {
    if (!event.altKey && key.toLowerCase() === "k") return "open-palette";
    return null;
  }

  if (event.altKey || event.repeat) return null;
  if (isEditableTarget(event.target)) return null;
  if (key === "?") return "show-shortcuts";
  if (event.shiftKey) return null;

  const lower = key.toLowerCase();
  if (lower === "s") return "toggle-timer";
  if (lower === "n") return "new-entry";
  return null;
}
