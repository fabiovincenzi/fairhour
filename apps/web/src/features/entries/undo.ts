import type { EntryCreatePayload, EntryDto, EntryUpdatePayload } from "./types";

export interface MergeUndoInput {
  readonly mergedId: string;
  readonly originals: readonly EntryDto[];
}

export interface MergeUndoPlan {
  readonly keptId: string;
  readonly update: EntryUpdatePayload;
  readonly create: readonly EntryCreatePayload[];
}

/** The two ids to merge back together when undoing a split. */
export function splitUndoIds(entries: readonly [EntryDto, EntryDto]): readonly [string, string] {
  return [entries[0].id, entries[1].id];
}

function createPayload(entry: EntryDto): EntryCreatePayload {
  return {
    projectId: entry.projectId,
    taskId: entry.taskId,
    description: entry.description,
    startedAt: entry.startedAt,
    endedAt: entry.endedAt,
    billable: entry.billable,
    tagIds: [...entry.tagIds],
    source: entry.source,
  };
}

/**
 * Turn the originals of a merge into the operations that restore them: the kept entry is updated
 * back to its original fields and every other original is created again.
 */
export function mergeUndoPlan(input: MergeUndoInput): MergeUndoPlan | null {
  const kept = input.originals.find((entry) => entry.id === input.mergedId);
  if (kept === undefined) return null;
  const create: EntryCreatePayload[] = [];
  for (const original of input.originals) {
    if (original.id === kept.id) continue;
    create.push(createPayload(original));
  }
  return {
    keptId: kept.id,
    update: {
      id: kept.id,
      projectId: kept.projectId,
      taskId: kept.taskId,
      description: kept.description,
      startedAt: kept.startedAt,
      endedAt: kept.endedAt,
      billable: kept.billable,
      tagIds: [...kept.tagIds],
      source: kept.source,
    },
    create,
  };
}
