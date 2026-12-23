// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import en from "../../../messages/en.json";
import { AppShortcuts } from "./app-shortcuts";
import type { TimerController } from "../timer/use-timer";

const mocks = vi.hoisted(() => ({
  timer: null as TimerController | null,
  push: vi.fn(),
}));

vi.mock("../timer/use-timer", () => ({
  useTimer: () => {
    if (mocks.timer === null) throw new Error("Timer controller not set");
    return mocks.timer;
  },
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mocks.push }),
}));

vi.mock("../quick-add/quick-add-dialog", () => ({
  QuickAddDialog: ({ open }: { readonly open: boolean }) =>
    open ? <div data-testid="quick-add-mock">Quick add open</div> : null,
}));

const start = vi.fn();
const stop = vi.fn();

function setTimer(overrides: Partial<TimerController> = {}): void {
  mocks.timer = {
    entry: null,
    elapsedSeconds: 0n,
    isLoading: false,
    isStarting: false,
    isStopping: false,
    errors: [],
    start,
    stop,
    ...overrides,
  };
}

function renderShortcuts(): void {
  render(
    <NextIntlClientProvider locale="en" messages={en}>
      <AppShortcuts />
      <input aria-label="Typing field" />
    </NextIntlClientProvider>,
  );
}

beforeEach(() => {
  start.mockReset();
  stop.mockReset();
  mocks.push.mockReset();
  setTimer();
});

afterEach(() => {
  cleanup();
  mocks.timer = null;
});

describe("AppShortcuts", () => {
  it("opens the command palette with Ctrl+K and Cmd+K, even while typing", () => {
    renderShortcuts();
    const input = screen.getByLabelText("Typing field");

    fireEvent.keyDown(input, { key: "k", ctrlKey: true });
    expect(screen.getByRole("dialog", { name: "Command palette" })).toBeTruthy();

    fireEvent.keyDown(window, { key: "k", metaKey: true });
    expect(screen.queryByRole("dialog", { name: "Command palette" })).toBeNull();
  });

  it("asks the palette for a new entry from the keyboard action", () => {
    renderShortcuts();
    fireEvent.keyDown(window, { key: "k", ctrlKey: true });
    fireEvent.click(screen.getByRole("button", { name: "Quick add entry" }));

    expect(screen.getByTestId("quick-add-mock")).toBeTruthy();
  });

  it("opens quick add with n and the shortcut help with ?", () => {
    renderShortcuts();

    fireEvent.keyDown(window, { key: "n" });
    expect(screen.getByTestId("quick-add-mock")).toBeTruthy();

    cleanup();
    setTimer();
    renderShortcuts();
    fireEvent.keyDown(window, { key: "?", shiftKey: true });
    expect(screen.getByRole("dialog", { name: "Keyboard shortcuts" })).toBeTruthy();
  });

  it("starts the timer with s and stops a running timer", () => {
    renderShortcuts();
    fireEvent.keyDown(window, { key: "s" });
    expect(start).toHaveBeenCalledTimes(1);

    cleanup();
    setTimer({
      entry: {
        id: "entry-1",
        workspaceId: "workspace-1",
        userId: "user-1",
        projectId: null,
        taskId: null,
        description: "Design",
        startedAt: "2026-01-01T10:00:00.000Z",
        endedAt: null,
        durationSeconds: "0",
        billable: true,
        source: "web",
        tagIds: [],
        createdAt: "2026-01-01T10:00:00.000Z",
        updatedAt: "2026-01-01T10:00:00.000Z",
        createdBy: null,
        updatedBy: null,
        deletedAt: null,
        deletedBy: null,
      },
    });
    renderShortcuts();
    fireEvent.keyDown(window, { key: "s" });
    expect(stop).toHaveBeenCalledTimes(1);
  });

  it("ignores single-key shortcuts while typing", () => {
    renderShortcuts();
    const input = screen.getByLabelText("Typing field");

    fireEvent.keyDown(input, { key: "s" });
    fireEvent.keyDown(input, { key: "n" });
    fireEvent.keyDown(input, { key: "?" });

    expect(start).not.toHaveBeenCalled();
    expect(screen.queryByTestId("quick-add-mock")).toBeNull();
    expect(screen.queryByRole("dialog", { name: "Keyboard shortcuts" })).toBeNull();
  });
});
