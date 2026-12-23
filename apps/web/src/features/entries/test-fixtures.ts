import type { EntryDto, ProjectOption, TagOption, TaskOption } from "./types";

const timestamp = "2026-01-01T00:00:00.000Z";

export function makeEntry(overrides: Partial<EntryDto> = {}): EntryDto {
  return {
    id: "entry-1",
    workspaceId: "workspace-1",
    userId: "user-1",
    projectId: null,
    taskId: null,
    description: "Design",
    startedAt: "2026-01-05T09:00:00.000Z",
    endedAt: "2026-01-05T10:00:00.000Z",
    durationSeconds: "3600",
    billable: true,
    source: "web",
    tagIds: [],
    createdAt: timestamp,
    updatedAt: timestamp,
    createdBy: null,
    updatedBy: null,
    deletedAt: null,
    deletedBy: null,
    ...overrides,
  };
}

export function makeProject(overrides: Partial<ProjectOption> = {}): ProjectOption {
  return {
    id: "project-1",
    workspaceId: "workspace-1",
    clientId: "client-1",
    name: "Website",
    code: null,
    description: null,
    currency: "EUR",
    billingMode: "hourly",
    fixedAmount: null,
    hoursPerDay: null,
    halfDayMaxHours: null,
    roundingKind: "none",
    roundingMinutes: null,
    roundingDirection: null,
    roundingScope: "entry",
    isBillable: true,
    color: null,
    startsOn: null,
    endsOn: null,
    createdAt: timestamp,
    updatedAt: timestamp,
    createdBy: null,
    updatedBy: null,
    archivedAt: null,
    archivedBy: null,
    ...overrides,
  };
}

export function makeTask(overrides: Partial<TaskOption> = {}): TaskOption {
  return {
    id: "task-1",
    workspaceId: "workspace-1",
    projectId: "project-1",
    name: "Frontend",
    description: null,
    estimateSeconds: null,
    isBillable: true,
    position: 0,
    createdAt: timestamp,
    updatedAt: timestamp,
    createdBy: null,
    updatedBy: null,
    archivedAt: null,
    archivedBy: null,
    ...overrides,
  };
}

export function makeTag(overrides: Partial<TagOption> = {}): TagOption {
  return {
    id: "tag-1",
    workspaceId: "workspace-1",
    name: "meeting",
    color: null,
    createdAt: timestamp,
    updatedAt: timestamp,
    createdBy: null,
    updatedBy: null,
    archivedAt: null,
    archivedBy: null,
    ...overrides,
  };
}
