import * as z from "zod";

import type { TrayMessages } from "./messages";

/** A project the tray menu can start a timer on. */
export const trayProjectSchema = z.strictObject({
  id: z.uuid(),
  name: z.string().trim().min(1).max(120),
});

export type TrayProject = z.infer<typeof trayProjectSchema>;

/** The subset of the REST project representation the tray reads. */
export const projectDtoSchema = z.object({
  id: z.uuid(),
  name: z.string().trim().min(1).max(120),
  archivedAt: z.iso.datetime().nullable(),
});

export const projectPageSchema = z.object({
  items: z.array(projectDtoSchema),
  nextCursor: z.string().nullable(),
});

/** The subset of the REST time entry representation the tray reads. */
export const timeEntryDtoSchema = z.object({
  id: z.uuid(),
  projectId: z.uuid().nullable(),
  startedAt: z.iso.datetime(),
  endedAt: z.iso.datetime().nullable(),
});

export const timeEntryPageSchema = z.object({
  items: z.array(timeEntryDtoSchema),
  nextCursor: z.string().nullable(),
});

export type TimeEntryDto = z.infer<typeof timeEntryDtoSchema>;

/** The timer the tray shows: the running entry and the project it belongs to. */
export const runningTimerSchema = z.strictObject({
  entryId: z.uuid(),
  projectId: z.uuid().nullable(),
  startedAt: z.iso.datetime(),
});

export type RunningTimer = z.infer<typeof runningTimerSchema>;

/** The menu labels and project rows the Tauri backend turns into a native tray menu. */
export const trayMenuSchema = z.strictObject({
  statusLabel: z.string().trim().min(1),
  primaryLabel: z.string().trim().min(1),
  projectsLabel: z.string().trim().min(1),
  noProjectsLabel: z.string().trim().min(1),
  showLabel: z.string().trim().min(1),
  quitLabel: z.string().trim().min(1),
  projects: z.array(
    z.strictObject({
      id: z.uuid(),
      name: z.string().trim().min(1),
      running: z.boolean(),
    }),
  ),
});

export type TrayMenu = z.infer<typeof trayMenuSchema>;

/** An action the user picked in the native tray menu. */
export const trayActionSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("toggle") }),
  z.strictObject({ kind: z.literal("project"), projectId: z.uuid() }),
]);

export type TrayAction = z.infer<typeof trayActionSchema>;

/** The first running entry (`endedAt: null`), preferring the most recently started one. */
export function findRunningEntry(entries: readonly TimeEntryDto[]): TimeEntryDto | null {
  let running: TimeEntryDto | null = null;
  for (const entry of entries) {
    if (entry.endedAt !== null) continue;
    if (running === null || Date.parse(entry.startedAt) > Date.parse(running.startedAt)) {
      running = entry;
    }
  }
  return running;
}

/** Whole seconds since `startedAt`, clamped at zero so a clock skew never shows negative time. */
export function elapsedSeconds(startedAt: string, now: string): number {
  const start = Date.parse(startedAt);
  const current = Date.parse(now);
  if (!Number.isFinite(start) || !Number.isFinite(current)) return 0;
  const seconds = Math.floor((current - start) / 1000);
  return seconds > 0 ? seconds : 0;
}

/**
 * Formats a running time for the menubar: `M:SS` under an hour and `H:MM:SS` above it. Seconds
 * are always shown because the title ticks live while the timer runs.
 */
export function formatElapsed(totalSeconds: number): string {
  const safe = Number.isFinite(totalSeconds) && totalSeconds > 0 ? Math.floor(totalSeconds) : 0;
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = safe % 60;
  const pad = (value: number): string => value.toString().padStart(2, "0");
  return hours > 0
    ? `${hours.toString()}:${pad(minutes)}:${pad(seconds)}`
    : `${pad(minutes)}:${pad(seconds)}`;
}

/** The menubar title for the current timer; an empty title when nothing is running. */
export function trayTitle(running: RunningTimer | null, now: string): string {
  return running === null ? "" : formatElapsed(elapsedSeconds(running.startedAt, now));
}

/** The project name for a running timer, falling back to the localized "no project" label. */
export function runningProjectName(
  running: RunningTimer | null,
  projects: readonly TrayProject[],
  messages: TrayMessages,
): string {
  const projectId = running?.projectId;
  if (projectId === null || projectId === undefined) return messages.noProject;
  return projects.find((project) => project.id === projectId)?.name ?? messages.noProject;
}

/** Builds the localized menu the Tauri backend renders: status, start/stop and the projects. */
export function buildTrayMenu(input: {
  readonly running: RunningTimer | null;
  readonly projects: readonly TrayProject[];
  readonly messages: TrayMessages;
}): TrayMenu {
  const { running, projects, messages } = input;
  return {
    statusLabel:
      running === null
        ? messages.idle
        : `${messages.running}: ${runningProjectName(running, projects, messages)}`,
    primaryLabel: running === null ? messages.start : messages.stop,
    projectsLabel: messages.projects,
    noProjectsLabel: messages.noProjects,
    showLabel: messages.show,
    quitLabel: messages.quit,
    projects: projects.map((project) => ({
      id: project.id,
      name: project.name,
      running: running?.projectId === project.id,
    })),
  };
}
