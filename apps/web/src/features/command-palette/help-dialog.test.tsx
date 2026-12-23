// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";

import en from "../../../messages/en.json";
import itMessages from "../../../messages/it.json";
import { HelpDialog } from "./help-dialog";
import { SHORTCUTS } from "./shortcuts";

afterEach(cleanup);

function renderHelpDialog(locale: "en" | "it" = "en", onOpenChange = vi.fn()): void {
  render(
    <NextIntlClientProvider locale={locale} messages={locale === "en" ? en : itMessages}>
      <button type="button">Outside</button>
      <HelpDialog open onOpenChange={onOpenChange} />
    </NextIntlClientProvider>,
  );
}

describe("HelpDialog", () => {
  it("lists every keyboard shortcut from the registry", () => {
    renderHelpDialog();

    const dialog = screen.getByRole("dialog", { name: "Keyboard shortcuts" });
    expect(dialog.textContent).toContain("Work faster without leaving the keyboard.");
    expect(dialog.querySelectorAll("dt")).toHaveLength(SHORTCUTS.length);
    for (const shortcut of SHORTCUTS) {
      expect(dialog.textContent).toContain(en.palette.help.shortcuts[shortcut.messageKey]);
      expect(dialog.textContent).toContain(en.palette.keys[shortcut.messageKey]);
    }
  });

  it("is labelled, traps focus inside the dialog and closes with Escape", async () => {
    const onOpenChange = vi.fn();
    renderHelpDialog("en", onOpenChange);

    const dialog = screen.getByRole("dialog", { name: "Keyboard shortcuts" });
    await waitFor(() => {
      expect(dialog.contains(document.activeElement)).toBe(true);
    });

    fireEvent.keyDown(document.activeElement ?? dialog, { key: "Tab" });
    expect(dialog.contains(document.activeElement)).toBe(true);

    fireEvent.keyDown(document, { key: "Escape" });
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it("uses the Italian translations", () => {
    renderHelpDialog("it");

    const dialog = screen.getByRole("dialog", { name: "Scorciatoie da tastiera" });
    expect(dialog.textContent).toContain("Lavora più veloce senza lasciare la tastiera.");
    expect(dialog.textContent).toContain("Apri la palette dei comandi");
    expect(dialog.textContent).toContain("Avvia o ferma il timer");
  });
});
