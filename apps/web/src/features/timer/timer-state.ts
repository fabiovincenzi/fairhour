import { formatClockDuration } from "@fairhour/ui";

import type { TimerEntry, TimerStartInput } from "./types";

const TIMER_TITLE_SEPARATOR = " · ";
const TIMER_PREFIX = /^(\d+:\d{2}:\d{2})(?: · (.*))?$/;

/** The running duration of a timer, clamped at zero for clock skew. */
export function elapsedSeconds(startedAt: string, nowMs: number): bigint {
  const startedMs = Date.parse(startedAt);
  if (!Number.isFinite(startedMs)) return 0n;
  const difference = nowMs - startedMs;
  if (difference <= 0) return 0n;
  return BigInt(Math.floor(difference / 1000));
}

/** Add the running clock to a page title. */
export function timerTitle(seconds: bigint, baseTitle: string): string {
  const clock = formatClockDuration(seconds, true);
  const trimmed = baseTitle.trim();
  return trimmed === "" ? clock : `${clock}${TIMER_TITLE_SEPARATOR}${trimmed}`;
}

/** Remove a timer prefix previously added by {@link timerTitle}. */
export function stripTimerTitle(title: string): string {
  const match = TIMER_PREFIX.exec(title);
  if (match === null) return title;
  return match[2] ?? "";
}

let fallbackId = 0;

/** A client-side id for an entry shown before the server answers. */
export function newOptimisticEntryId(): string {
  const cryptoApi = globalThis.crypto as { randomUUID?: () => string } | undefined;
  if (cryptoApi?.randomUUID !== undefined) return cryptoApi.randomUUID();
  fallbackId += 1;
  return `optimistic-${fallbackId.toString()}`;
}

/** The running entry to show optimistically while `timer.start` is in flight. */
export function optimisticTimerEntry(
  input: TimerStartInput,
  nowIso: string,
  id: string,
): TimerEntry {
  return {
    id,
    workspaceId: "",
    userId: "",
    projectId: input.projectId ?? null,
    taskId: input.taskId ?? null,
    description: input.description ?? "",
    startedAt: input.startedAt ?? nowIso,
    endedAt: null,
    durationSeconds: "0",
    billable: input.billable ?? true,
    source: input.source ?? "web",
    tagIds: input.tagIds ?? [],
    createdAt: nowIso,
    updatedAt: nowIso,
    createdBy: null,
    updatedBy: null,
    deletedAt: null,
    deletedBy: null,
  };
}
