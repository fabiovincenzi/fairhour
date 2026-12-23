import { describe, expect, it } from "vitest";

import { makeEntry } from "./test-fixtures";
import {
  emptyEntryFormValues,
  entryFormValuesFromDto,
  splitMidpointValue,
  validateEntryFormValues,
  validateSplitInstant,
} from "./validation";

describe("entry form validation", () => {
  it("converts valid local values to UTC payloads", () => {
    const values = {
      ...emptyEntryFormValues(
        "Europe/Rome",
        "2026-01-15T08:00:00.000Z",
        "2026-01-15T09:00:00.000Z",
      ),
      description: "  Website  ",
      projectId: "project-1",
      taskId: "task-1",
      tagIds: ["tag-1", "tag-1"],
    };
    expect(validateEntryFormValues(values, "Europe/Rome")).toEqual({
      ok: true,
      payload: {
        description: "Website",
        projectId: "project-1",
        taskId: "task-1",
        startedAt: "2026-01-15T08:00:00.000Z",
        endedAt: "2026-01-15T09:00:00.000Z",
        billable: true,
        tagIds: ["tag-1"],
      },
    });
  });

  it("clears the task when no project is selected and allows a running entry", () => {
    const values = {
      ...emptyEntryFormValues("UTC", "2026-01-15T08:00:00.000Z", "2026-01-15T09:00:00.000Z"),
      taskId: "task-1",
      endedAt: "",
    };
    const result = validateEntryFormValues(values, "UTC");
    expect(result).toEqual({
      ok: true,
      payload: {
        description: "",
        projectId: null,
        taskId: null,
        startedAt: "2026-01-15T08:00:00.000Z",
        endedAt: null,
        billable: true,
        tagIds: [],
      },
    });
  });

  it("reports invalid and reversed times", () => {
    const invalidStart = {
      ...emptyEntryFormValues("UTC", "2026-01-15T08:00:00.000Z", "2026-01-15T09:00:00.000Z"),
      startedAt: "",
    };
    expect(validateEntryFormValues(invalidStart, "UTC")).toEqual({
      ok: false,
      errors: { startedAt: "validation.startInvalid" },
    });

    const invalidEnd = {
      ...emptyEntryFormValues("UTC", "2026-01-15T08:00:00.000Z", "2026-01-15T09:00:00.000Z"),
      endedAt: "not-a-date",
    };
    expect(validateEntryFormValues(invalidEnd, "UTC")).toEqual({
      ok: false,
      errors: { endedAt: "validation.endInvalid" },
    });

    const reversed = {
      ...emptyEntryFormValues("UTC", "2026-01-15T09:00:00.000Z", "2026-01-15T08:00:00.000Z"),
      endedAt: "2026-01-15T08:00",
    };
    expect(validateEntryFormValues(reversed, "UTC")).toEqual({
      ok: false,
      errors: { endedAt: "validation.endAfterStart" },
    });
  });

  it("builds form values from an entry and a running entry keeps an empty end", () => {
    const entry = makeEntry({
      projectId: "project-1",
      taskId: "task-1",
      tagIds: ["tag-1"],
      startedAt: "2026-01-15T08:00:00.000Z",
      endedAt: "2026-01-15T09:30:00.000Z",
    });
    expect(entryFormValuesFromDto(entry, "Europe/Rome")).toMatchObject({
      projectId: "project-1",
      taskId: "task-1",
      startedAt: "2026-01-15T09:00:00",
      endedAt: "2026-01-15T10:30:00",
      tagIds: ["tag-1"],
    });
    const running = makeEntry({ endedAt: null, projectId: null, taskId: null });
    expect(entryFormValuesFromDto(running, "UTC").endedAt).toBe("");
    expect(entryFormValuesFromDto(running, "UTC").projectId).toBe("");
  });

  it("requires the split instant to lie strictly inside the entry", () => {
    const entry = makeEntry({
      startedAt: "2026-01-15T08:00:00.000Z",
      endedAt: "2026-01-15T10:00:00.000Z",
    });
    expect(validateSplitInstant(entry, "2026-01-15T09:00", "UTC")).toEqual({
      instant: "2026-01-15T09:00:00.000Z",
      error: null,
    });
    expect(validateSplitInstant(entry, "2026-01-15T08:00", "UTC").error).toBe(
      "validation.splitInside",
    );
    expect(validateSplitInstant(entry, "2026-01-15T10:00", "UTC").error).toBe(
      "validation.splitInside",
    );
    expect(validateSplitInstant(entry, "bad", "UTC").error).toBe("validation.splitInside");
    const running = makeEntry({ endedAt: null });
    expect(validateSplitInstant(running, "2026-01-15T09:00", "UTC").error).toBe(
      "validation.splitInside",
    );
  });

  it("formats the midpoint of a stopped entry", () => {
    const entry = makeEntry({
      startedAt: "2026-01-15T08:00:00.000Z",
      endedAt: "2026-01-15T09:00:00.000Z",
    });
    expect(splitMidpointValue(entry, "Europe/Rome")).toBe("2026-01-15T09:30:00");
    expect(splitMidpointValue(makeEntry({ endedAt: null }), "UTC")).toBe("");
  });
});
