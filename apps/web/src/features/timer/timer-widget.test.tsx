// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";

import en from "../../../messages/en.json";
import { TimerWidget } from "./timer-widget";
import type { TimerController } from "./use-timer";
import type { TimerEntry } from "./types";

const controller = vi.hoisted(() => ({
  current: null as TimerController | null,
}));

vi.mock("./use-timer", () => ({
  useTimer: () => {
    if (controller.current === null) throw new Error("Timer controller not set");
    return controller.current;
  },
}));

function makeEntry(overrides: Partial<TimerEntry> = {}): TimerEntry {
  return {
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
    ...overrides,
  };
}

function setController(overrides: Partial<TimerController> = {}) {
  const start = vi.fn();
  const stop = vi.fn();
  controller.current = {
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
  return { start, stop };
}

function renderWidget(): void {
  render(
    <NextIntlClientProvider locale="en" messages={en}>
      <TimerWidget />
    </NextIntlClientProvider>,
  );
}

afterEach(() => {
  cleanup();
  controller.current = null;
});

describe("TimerWidget", () => {
  it("starts a timer with the typed description", () => {
    const { start } = setController();
    renderWidget();

    expect(screen.getByText("No timer running")).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Description"), { target: { value: "  Design  " } });
    fireEvent.click(screen.getByRole("button", { name: "Start timer" }));

    expect(start).toHaveBeenCalledWith({ description: "Design" });
    expect(screen.getByLabelText<HTMLInputElement>("Description").value).toBe("");
  });

  it("starts an empty timer when no description is entered", () => {
    const { start } = setController();
    renderWidget();

    fireEvent.click(screen.getByRole("button", { name: "Start timer" }));
    expect(start).toHaveBeenCalledWith({});
  });

  it("shows the running time and stops the current entry", () => {
    const { stop } = setController({
      entry: makeEntry(),
      elapsedSeconds: 65n,
    });
    renderWidget();

    expect(screen.getByText("0:01:05")).toBeTruthy();
    expect(screen.getByText("Design")).toBeTruthy();
    expect(screen.getByText("Running")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Stop timer" }));
    expect(stop).toHaveBeenCalledTimes(1);
  });

  it("shows loading and pending labels", () => {
    setController({ isLoading: true });
    renderWidget();
    expect(screen.getByText("Loading timer…")).toBeTruthy();
    cleanup();

    setController({ isStarting: true });
    renderWidget();
    expect(screen.getByRole("button", { name: "Starting…" })).toBeTruthy();
  });
});
