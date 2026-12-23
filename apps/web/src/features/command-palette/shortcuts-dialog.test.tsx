// @vitest-environment jsdom

import { cleanup, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";

import en from "../../../messages/en.json";
import { ShortcutsDialog } from "./shortcuts-dialog";

afterEach(cleanup);

describe("ShortcutsDialog", () => {
  it("lists every keyboard shortcut", () => {
    render(
      <NextIntlClientProvider locale="en" messages={en}>
        <ShortcutsDialog open onOpenChange={vi.fn()} />
      </NextIntlClientProvider>,
    );

    const dialog = screen.getByRole("dialog", { name: "Keyboard shortcuts" });
    expect(dialog.textContent).toContain("Open the command palette");
    expect(dialog.textContent).toContain("Start or stop the timer");
    expect(dialog.textContent).toContain("New entry");
    expect(dialog.textContent).toContain("Show keyboard shortcuts");
    expect(dialog.textContent).toContain("Ctrl/⌘ K");
    expect(dialog.textContent).toContain("S");
    expect(dialog.textContent).toContain("N");
    expect(dialog.textContent).toContain("?");
  });
});
