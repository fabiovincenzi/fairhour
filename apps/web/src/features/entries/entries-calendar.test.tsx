// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";

import en from "../../../messages/en.json";
import { EntriesCalendar } from "./entries-calendar";
import { computeOverlaps } from "./overlaps";
import { makeEntry } from "./test-fixtures";

afterEach(cleanup);

function renderCalendar(props: Partial<Parameters<typeof EntriesCalendar>[0]> = {}) {
  const entries = props.entries ?? [
    makeEntry({
      id: "a",
      description: "Design",
      startedAt: "2026-01-05T09:00:00.000Z",
      endedAt: "2026-01-05T10:00:00.000Z",
    }),
  ];
  const onCreateRange = vi.fn();
  const onEdit = vi.fn();
  const onResize = vi.fn().mockResolvedValue(true);
  render(
    <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
      <EntriesCalendar
        weekStart="2026-01-05"
        entries={entries}
        timeZone="UTC"
        now="2026-01-06T00:00:00.000Z"
        overlaps={computeOverlaps(entries, "2026-01-06T00:00:00.000Z")}
        onCreateRange={onCreateRange}
        onEdit={onEdit}
        onResize={onResize}
        {...props}
      />
    </NextIntlClientProvider>,
  );
  return { onCreateRange, onEdit, onResize };
}

function rect(top = 0, height = 1440): DOMRect {
  return {
    x: 0,
    y: top,
    top,
    left: 0,
    right: 100,
    bottom: top + height,
    width: 100,
    height,
    toJSON: () => ({}),
  };
}

describe("EntriesCalendar", () => {
  it("opens the editor when an entry is activated", () => {
    const entry = makeEntry({
      id: "a",
      description: "Design",
      startedAt: "2026-01-05T09:00:00.000Z",
      endedAt: "2026-01-05T10:00:00.000Z",
    });
    const { onEdit } = renderCalendar({ entries: [entry] });
    fireEvent.click(screen.getByRole("button", { name: /Design, 09:00 to 10:00/ }));
    expect(onEdit).toHaveBeenCalledWith(entry);
  });

  it("creates an entry from the keyboard-accessible day button", () => {
    const { onCreateRange } = renderCalendar({ entries: [] });
    fireEvent.click(screen.getByRole("button", { name: /Add entry on Monday, January 5/ }));
    expect(onCreateRange).toHaveBeenCalledWith(
      "2026-01-05T09:00:00.000Z",
      "2026-01-05T10:00:00.000Z",
    );
  });

  it("resizes a stopped entry from its keyboard focusable handles", () => {
    const entry = makeEntry({
      id: "a",
      description: "Design",
      startedAt: "2026-01-05T09:00:00.000Z",
      endedAt: "2026-01-05T10:00:00.000Z",
    });
    const { onResize } = renderCalendar({ entries: [entry] });

    const endHandle = screen.getByRole("button", { name: /Resize end of Design/ });
    fireEvent.keyDown(endHandle, { key: "ArrowDown" });
    expect(onResize).toHaveBeenLastCalledWith(
      entry,
      "2026-01-05T09:00:00.000Z",
      "2026-01-05T10:15:00.000Z",
    );

    const startHandle = screen.getByRole("button", { name: /Resize start of Design/ });
    fireEvent.keyDown(startHandle, { key: "ArrowUp" });
    expect(onResize).toHaveBeenLastCalledWith(
      entry,
      "2026-01-05T08:45:00.000Z",
      "2026-01-05T10:00:00.000Z",
    );
  });

  it("creates an entry by dragging on a day column", () => {
    const { onCreateRange } = renderCalendar({ entries: [] });
    const column = screen.getByRole("group", { name: "Entries on Monday, January 5" });
    vi.spyOn(column, "getBoundingClientRect").mockReturnValue(rect());
    fireEvent.pointerDown(column, { button: 0, clientY: 540 });
    fireEvent.pointerMove(window, { clientY: 600 });
    fireEvent.pointerUp(window);
    expect(onCreateRange).toHaveBeenCalledWith(
      "2026-01-05T09:00:00.000Z",
      "2026-01-05T10:00:00.000Z",
    );
  });

  it("resizes an entry by dragging its end handle", () => {
    const entry = makeEntry({
      id: "a",
      description: "Design",
      startedAt: "2026-01-05T09:00:00.000Z",
      endedAt: "2026-01-05T10:00:00.000Z",
    });
    const { onResize } = renderCalendar({ entries: [entry] });
    const column = screen.getByRole("group", { name: "Entries on Monday, January 5" });
    vi.spyOn(column, "getBoundingClientRect").mockReturnValue(rect());
    const endHandle = screen.getByRole("button", { name: /Resize end of Design/ });
    fireEvent.pointerDown(endHandle, { button: 0, clientY: 600 });
    fireEvent.pointerMove(window, { clientY: 630 });
    fireEvent.pointerUp(window);
    expect(onResize).toHaveBeenCalledWith(
      entry,
      "2026-01-05T09:00:00.000Z",
      "2026-01-05T10:30:00.000Z",
    );
  });

  it("highlights overlaps and hides resize handles on running entries", () => {
    const first = makeEntry({
      id: "a",
      description: "Alpha",
      startedAt: "2026-01-05T09:00:00.000Z",
      endedAt: "2026-01-05T11:00:00.000Z",
    });
    const second = makeEntry({
      id: "b",
      description: "Beta",
      startedAt: "2026-01-05T10:00:00.000Z",
      endedAt: "2026-01-05T12:00:00.000Z",
    });
    const { container } = render(
      <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
        <EntriesCalendar
          weekStart="2026-01-05"
          entries={[first, second]}
          timeZone="UTC"
          now="2026-01-05T13:00:00.000Z"
          overlaps={computeOverlaps([first, second], "2026-01-05T13:00:00.000Z")}
          onCreateRange={vi.fn()}
          onEdit={vi.fn()}
          onResize={vi.fn().mockResolvedValue(true)}
        />
      </NextIntlClientProvider>,
    );
    expect(container.querySelector('[data-entry-id="a"]')?.className).toContain("border-danger");
    expect(container.querySelector('[data-entry-id="b"]')?.className).toContain("border-danger");

    cleanup();
    const running = makeEntry({
      id: "run",
      description: "Running work",
      startedAt: "2026-01-05T09:00:00.000Z",
      endedAt: null,
      durationSeconds: "0",
    });
    renderCalendar({ entries: [running] });
    expect(screen.queryByRole("button", { name: /Resize/ })).toBeNull();
  });
});
