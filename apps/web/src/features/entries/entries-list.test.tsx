// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";

import en from "../../../messages/en.json";
import { EntriesList } from "./entries-list";
import { computeOverlaps } from "./overlaps";
import { makeEntry, makeProject, makeTag, makeTask } from "./test-fixtures";

afterEach(cleanup);

function renderList(props: Partial<Parameters<typeof EntriesList>[0]> = {}) {
  const entries = props.entries ?? [
    makeEntry({
      id: "a",
      description: "Alpha",
      startedAt: "2026-01-05T09:00:00.000Z",
      endedAt: "2026-01-05T10:00:00.000Z",
    }),
  ];
  const now = props.now ?? "2026-01-06T00:00:00.000Z";
  const onUpdate = vi.fn().mockResolvedValue(true);
  const onSplit = vi.fn().mockResolvedValue(true);
  const onDelete = vi.fn().mockResolvedValue(true);
  const onBulkUpdate = vi.fn().mockResolvedValue(true);
  const onMerge = vi.fn().mockResolvedValue(true);
  const onDeleteSelected = vi.fn().mockResolvedValue(true);
  const onSelectionChange = vi.fn();
  render(
    <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
      <EntriesList
        entries={entries}
        days={["2026-01-05", "2026-01-06", "2026-01-07"]}
        timeZone="UTC"
        locale="en"
        now={now}
        projects={[makeProject()]}
        tasks={[makeTask()]}
        tags={[makeTag()]}
        overlaps={props.overlaps ?? computeOverlaps(entries, now)}
        selectedIds={props.selectedIds ?? new Set()}
        onSelectionChange={props.onSelectionChange ?? onSelectionChange}
        onUpdate={onUpdate}
        onSplit={onSplit}
        onDelete={onDelete}
        onBulkUpdate={onBulkUpdate}
        onMerge={onMerge}
        onDeleteSelected={onDeleteSelected}
        {...props}
      />
    </NextIntlClientProvider>,
  );
  return {
    onUpdate,
    onSplit,
    onDelete,
    onBulkUpdate,
    onMerge,
    onDeleteSelected,
    onSelectionChange,
  };
}

describe("EntriesList", () => {
  it("groups by local day, shows the total and highlights overlaps", () => {
    const first = makeEntry({
      id: "a",
      description: "Alpha",
      startedAt: "2026-01-05T09:00:00.000Z",
      endedAt: "2026-01-05T11:00:00.000Z",
    });
    const second = makeEntry({
      id: "b",
      description: "Beta",
      projectId: "project-1",
      taskId: "task-1",
      startedAt: "2026-01-05T10:00:00.000Z",
      endedAt: "2026-01-05T12:00:00.000Z",
    });
    renderList({ entries: [first, second] });
    expect(screen.getByRole("heading", { name: "Monday, January 5" })).toBeTruthy();
    expect(screen.getByText("Total: 4:00")).toBeTruthy();
    expect(screen.getAllByText("Overlap")).toHaveLength(2);
    expect(screen.getByText("Website")).toBeTruthy();
    expect(screen.getByText("Frontend")).toBeTruthy();
  });

  it("edits an entry inline", async () => {
    const { onUpdate } = renderList();
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    fireEvent.change(screen.getByLabelText("Description"), { target: { value: "Updated" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => {
      expect(onUpdate).toHaveBeenCalledWith(
        expect.objectContaining({
          id: "a",
          description: "Updated",
          startedAt: "2026-01-05T09:00:00.000Z",
          endedAt: "2026-01-05T10:00:00.000Z",
        }),
      );
    });
  });

  it("splits an entry at an inline time and validates the boundary", async () => {
    const { onSplit } = renderList();
    fireEvent.click(screen.getByRole("button", { name: "Split" }));
    const input = screen.getByLabelText<HTMLInputElement>("Split at");
    expect(input.value).toBe("2026-01-05T09:30");

    fireEvent.change(input, { target: { value: "2026-01-05T09:00:00" } });
    fireEvent.click(screen.getByRole("button", { name: "Split here" }));
    expect(screen.getByText("Pick a time strictly inside the entry.")).toBeTruthy();
    expect(onSplit).not.toHaveBeenCalled();

    fireEvent.change(input, { target: { value: "2026-01-05T09:45:00" } });
    fireEvent.click(screen.getByRole("button", { name: "Split here" }));
    await waitFor(() => {
      expect(onSplit).toHaveBeenCalledWith("a", "2026-01-05T09:45:00.000Z");
    });
  });

  it("shows bulk actions and merges selected entries in time order", async () => {
    const alpha = makeEntry({
      id: "a",
      description: "Alpha",
      startedAt: "2026-01-05T09:00:00.000Z",
      endedAt: "2026-01-05T10:00:00.000Z",
    });
    const beta = makeEntry({
      id: "b",
      description: "Beta",
      startedAt: "2026-01-05T10:00:00.000Z",
      endedAt: "2026-01-05T11:00:00.000Z",
    });
    const selected = new Set(["a", "b"]);
    const { onMerge } = renderList({
      entries: [alpha, beta],
      selectedIds: selected,
    });
    expect(screen.getByText("2 selected")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Merge selected" }));
    await waitFor(() => {
      expect(onMerge).toHaveBeenCalledWith(["a", "b"]);
    });
  });

  it("applies bulk billable changes and selects entries", async () => {
    const alpha = makeEntry({ id: "a", description: "Alpha" });
    const beta = makeEntry({
      id: "b",
      description: "Beta",
      startedAt: "2026-01-05T10:00:00.000Z",
      endedAt: "2026-01-05T11:00:00.000Z",
    });
    const { onSelectionChange } = renderList({
      entries: [alpha, beta],
    });
    fireEvent.click(screen.getByLabelText("Select Alpha"));
    expect(onSelectionChange).toHaveBeenCalledWith(new Set(["a"]));

    cleanup();
    const second = renderList({
      entries: [alpha, beta],
      selectedIds: new Set(["a", "b"]),
    });
    fireEvent.click(screen.getByRole("button", { name: "Mark non-billable" }));
    await waitFor(() => {
      expect(second.onBulkUpdate).toHaveBeenCalledWith(["a", "b"], { billable: false });
    });
  });
});
