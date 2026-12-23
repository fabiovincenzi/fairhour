import { epochSeconds, instantFromEpochSeconds } from "@fairhour/core";

import { formatDateTimeLocalValue, parseLocalDateTimeValue } from "./time";
import type { EntryDto } from "./types";

export interface EntryFormValues {
  readonly description: string;
  readonly projectId: string;
  readonly taskId: string;
  readonly startedAt: string;
  readonly endedAt: string;
  readonly billable: boolean;
  readonly tagIds: readonly string[];
}

export interface EntryFormPayload {
  readonly description: string;
  readonly projectId: string | null;
  readonly taskId: string | null;
  readonly startedAt: string;
  readonly endedAt: string | null;
  readonly billable: boolean;
  readonly tagIds: readonly string[];
}

export type EntryFormErrors = Readonly<Record<string, string>>;

export type EntryFormValidation =
  | { readonly ok: true; readonly payload: EntryFormPayload }
  | { readonly ok: false; readonly errors: EntryFormErrors };

export function emptyEntryFormValues(
  timeZone: string,
  startInstant: string,
  endInstant: string,
): EntryFormValues {
  return {
    description: "",
    projectId: "",
    taskId: "",
    startedAt: formatDateTimeLocalValue(startInstant, timeZone, { seconds: true }),
    endedAt: formatDateTimeLocalValue(endInstant, timeZone, { seconds: true }),
    billable: true,
    tagIds: [],
  };
}

export function entryFormValuesFromDto(entry: EntryDto, timeZone: string): EntryFormValues {
  return {
    description: entry.description,
    projectId: entry.projectId ?? "",
    taskId: entry.taskId ?? "",
    startedAt: formatDateTimeLocalValue(entry.startedAt, timeZone, { seconds: true }),
    endedAt:
      entry.endedAt === null
        ? ""
        : formatDateTimeLocalValue(entry.endedAt, timeZone, { seconds: true }),
    billable: entry.billable,
    tagIds: [...entry.tagIds],
  };
}

export function validateEntryFormValues(
  values: EntryFormValues,
  timeZone: string,
): EntryFormValidation {
  const errors: Record<string, string> = {};
  const startedAt = parseLocalDateTimeValue(values.startedAt, timeZone);
  if (startedAt === null) errors.startedAt = "validation.startInvalid";

  let endedAt: string | null = null;
  if (values.endedAt.trim() !== "") {
    endedAt = parseLocalDateTimeValue(values.endedAt, timeZone);
    if (endedAt === null) errors.endedAt = "validation.endInvalid";
    else if (startedAt !== null && epochSeconds(endedAt) <= epochSeconds(startedAt)) {
      errors.endedAt = "validation.endAfterStart";
    }
  }

  if (Object.keys(errors).length > 0 || startedAt === null) return { ok: false, errors };

  const projectId = values.projectId.trim() === "" ? null : values.projectId.trim();
  const taskId =
    projectId === null ? null : values.taskId.trim() === "" ? null : values.taskId.trim();
  return {
    ok: true,
    payload: {
      description: values.description.trim(),
      projectId,
      taskId,
      startedAt,
      endedAt,
      billable: values.billable,
      tagIds: [...new Set(values.tagIds)],
    },
  };
}

export interface SplitFormValidation {
  readonly instant: string | null;
  readonly error: string | null;
}

/** Validate that a split instant lies strictly between the entry's start and end. */
export function validateSplitInstant(
  entry: EntryDto,
  value: string,
  timeZone: string,
): SplitFormValidation {
  const instant = parseLocalDateTimeValue(value, timeZone);
  if (instant === null || entry.endedAt === null) {
    return { instant: null, error: "validation.splitInside" };
  }
  const at = epochSeconds(instant);
  if (at <= epochSeconds(entry.startedAt) || at >= epochSeconds(entry.endedAt)) {
    return { instant: null, error: "validation.splitInside" };
  }
  return { instant, error: null };
}

/** The midpoint of a stopped entry formatted for a `datetime-local` input. */
export function splitMidpointValue(entry: EntryDto, timeZone: string): string {
  if (entry.endedAt === null) return "";
  const start = epochSeconds(entry.startedAt);
  const end = epochSeconds(entry.endedAt);
  const midpoint = start + (end - start) / 2n;
  const instant = instantFromEpochSeconds(midpoint);
  return formatDateTimeLocalValue(instant, timeZone, { seconds: true });
}
