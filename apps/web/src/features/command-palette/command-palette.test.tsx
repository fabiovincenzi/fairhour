// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";

import en from "../../../messages/en.json";
import { CommandPalette, type CommandPaletteProps } from "./command-palette";

const push = vi.hoisted(() => vi.fn());

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push }),
}));

afterEach(() => {
  cleanup();
  push.mockReset();
});

function renderPalette(overrides: Partial<CommandPaletteProps> = {}) {
  const props: CommandPaletteProps = {
    open: true,
    onOpenChange: vi.fn(),
    timerRunning: false,
    onQuickAdd: vi.fn(),
    onToggleTimer: vi.fn(),
    onShowShortcuts: vi.fn(),
    ...overrides,
  };
  render(
    <NextIntlClientProvider locale="en" messages={en}>
      <CommandPalette {...props} />
    </NextIntlClientProvider>,
  );
  return props;
}

describe("CommandPalette", () => {
  it("lists navigation and actions", () => {
    renderPalette();

    expect(screen.getByRole("dialog", { name: "Command palette" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Dashboard" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Time entries" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Quick add entry" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Start timer" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Keyboard shortcuts" })).toBeTruthy();
  });

  it("shows the stop timer action while a timer runs", () => {
    renderPalette({ timerRunning: true });

    expect(screen.getByRole("button", { name: "Stop timer" })).toBeTruthy();
  });

  it("filters commands as the user types", () => {
    renderPalette();
    fireEvent.change(screen.getByLabelText("Search commands"), { target: { value: "entries" } });

    expect(screen.getByRole("button", { name: "Time entries" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Dashboard" })).toBeNull();

    fireEvent.change(screen.getByLabelText("Search commands"), { target: { value: "zzz" } });
    expect(screen.getByText("No commands found.")).toBeTruthy();
  });

  it("navigates to the selected page and closes", () => {
    const props = renderPalette();
    const search = screen.getByLabelText("Search commands");

    fireEvent.keyDown(search, { key: "ArrowDown" });
    fireEvent.keyDown(search, { key: "Enter" });

    expect(push).toHaveBeenCalledWith("/clients");
    expect(props.onOpenChange).toHaveBeenCalledWith(false);
  });

  it("runs the quick add, timer and shortcut actions", () => {
    const quickAddProps = renderPalette();
    fireEvent.click(screen.getByRole("button", { name: "Quick add entry" }));
    expect(quickAddProps.onQuickAdd).toHaveBeenCalledTimes(1);
    expect(quickAddProps.onOpenChange).toHaveBeenCalledWith(false);

    cleanup();
    const timerProps = renderPalette();
    fireEvent.click(screen.getByRole("button", { name: "Start timer" }));
    expect(timerProps.onToggleTimer).toHaveBeenCalledTimes(1);

    cleanup();
    const shortcutsProps = renderPalette();
    fireEvent.click(screen.getByRole("button", { name: "Keyboard shortcuts" }));
    expect(shortcutsProps.onShowShortcuts).toHaveBeenCalledTimes(1);
  });
});
