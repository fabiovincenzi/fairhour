import { describe, expect, it } from "vitest";

import { isEditableTarget, SHORTCUTS, shortcutForEvent, type KeyEventLike } from "./shortcuts";

function event(overrides: Partial<KeyEventLike> = {}): KeyEventLike {
  return {
    key: "",
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    shiftKey: false,
    repeat: false,
    defaultPrevented: false,
    target: null,
    ...overrides,
  };
}

describe("SHORTCUTS", () => {
  it("lists every shortcut action once", () => {
    const actions = SHORTCUTS.map((shortcut) => shortcut.action);
    expect(actions).toEqual(["open-palette", "toggle-timer", "new-entry", "show-shortcuts"]);
    expect(new Set(actions).size).toBe(actions.length);
  });
});

describe("isEditableTarget", () => {
  it("recognises form controls and editable content", () => {
    expect(isEditableTarget(null)).toBe(false);
    expect(isEditableTarget({ tagName: "INPUT" } as unknown as EventTarget)).toBe(true);
    expect(isEditableTarget({ tagName: "textarea" } as unknown as EventTarget)).toBe(true);
    expect(isEditableTarget({ tagName: "SELECT" } as unknown as EventTarget)).toBe(true);
    expect(isEditableTarget({ isContentEditable: true } as unknown as EventTarget)).toBe(true);
    expect(
      isEditableTarget({
        tagName: "DIV",
        getAttribute: (name: string) => (name === "role" ? "textbox" : null),
      } as unknown as EventTarget),
    ).toBe(true);
    expect(
      isEditableTarget({
        tagName: "DIV",
        getAttribute: (name: string) => (name === "contenteditable" ? "true" : null),
      } as unknown as EventTarget),
    ).toBe(true);
    expect(isEditableTarget({ tagName: "BUTTON" } as unknown as EventTarget)).toBe(false);
  });
});

describe("shortcutForEvent", () => {
  it("opens the palette with Ctrl or Cmd and K, even while typing", () => {
    const input = { tagName: "INPUT" } as unknown as EventTarget;
    expect(shortcutForEvent(event({ key: "k", ctrlKey: true }))).toBe("open-palette");
    expect(shortcutForEvent(event({ key: "K", metaKey: true, target: input }))).toBe(
      "open-palette",
    );
    expect(shortcutForEvent(event({ key: "k", ctrlKey: true, altKey: true }))).toBeNull();
  });

  it("maps the single-key shortcuts", () => {
    expect(shortcutForEvent(event({ key: "s" }))).toBe("toggle-timer");
    expect(shortcutForEvent(event({ key: "n" }))).toBe("new-entry");
    expect(shortcutForEvent(event({ key: "?", shiftKey: true }))).toBe("show-shortcuts");
    expect(shortcutForEvent(event({ key: "x" }))).toBeNull();
  });

  it("ignores shortcuts in editable fields, on repeat, with modifiers or when handled", () => {
    const input = { tagName: "INPUT" } as unknown as EventTarget;
    expect(shortcutForEvent(event({ key: "s", target: input }))).toBeNull();
    expect(shortcutForEvent(event({ key: "s", repeat: true }))).toBeNull();
    expect(shortcutForEvent(event({ key: "s", altKey: true }))).toBeNull();
    expect(shortcutForEvent(event({ key: "s", ctrlKey: true }))).toBeNull();
    expect(shortcutForEvent(event({ key: "S", shiftKey: true }))).toBeNull();
    expect(shortcutForEvent(event({ key: "s", defaultPrevented: true }))).toBeNull();
    expect(shortcutForEvent(event({ key: "s", isComposing: true }))).toBeNull();
    expect(shortcutForEvent(event({ key: "" }))).toBeNull();
  });
});
