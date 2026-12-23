import { describe, expect, it } from "vitest";

import { makeEntry } from "./test-fixtures";
import { mergeUndoPlan, splitUndoIds } from "./undo";

describe("split and merge undo plans", () => {
  it("merges the two split ids back together", () => {
    const first = makeEntry({ id: "first" });
    const second = makeEntry({ id: "second" });
    expect(splitUndoIds([first, second])).toEqual(["first", "second"]);
  });

  it("updates the kept entry and recreates every other original", () => {
    const kept = makeEntry({
      id: "kept",
      description: "First",
      projectId: "project-1",
      taskId: "task-1",
      tagIds: ["tag-1"],
      startedAt: "2026-01-05T09:00:00.000Z",
      endedAt: "2026-01-05T10:00:00.000Z",
    });
    const other = makeEntry({
      id: "other",
      description: "Second",
      projectId: "project-1",
      taskId: "task-1",
      tagIds: ["tag-2"],
      startedAt: "2026-01-05T10:00:00.000Z",
      endedAt: "2026-01-05T11:00:00.000Z",
    });
    const plan = mergeUndoPlan({ mergedId: "kept", originals: [kept, other] });
    expect(plan).not.toBeNull();
    expect(plan?.keptId).toBe("kept");
    expect(plan?.update).toEqual({
      id: "kept",
      projectId: "project-1",
      taskId: "task-1",
      description: "First",
      startedAt: "2026-01-05T09:00:00.000Z",
      endedAt: "2026-01-05T10:00:00.000Z",
      billable: true,
      tagIds: ["tag-1"],
      source: "web",
    });
    expect(plan?.create).toEqual([
      {
        projectId: "project-1",
        taskId: "task-1",
        description: "Second",
        startedAt: "2026-01-05T10:00:00.000Z",
        endedAt: "2026-01-05T11:00:00.000Z",
        billable: true,
        tagIds: ["tag-2"],
        source: "web",
      },
    ]);
  });

  it("returns null when the merged id is not among the originals", () => {
    expect(mergeUndoPlan({ mergedId: "missing", originals: [makeEntry()] })).toBeNull();
  });
});
