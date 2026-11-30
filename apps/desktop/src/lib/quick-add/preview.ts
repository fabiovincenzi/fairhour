import { parseQuickAdd } from "@fairhour/core";
import type { QuickAddDraft, QuickAddOptions } from "@fairhour/core";

/** The inputs the desktop quick-add preview derives from the app environment. */
export type QuickAddInputs = Pick<QuickAddOptions, "now" | "timeZone" | "locale">;

/** Parses a time entry with the shared core parser; the desktop app has no projects or tags yet. */
export function previewQuickAdd(input: string, inputs: QuickAddInputs): QuickAddDraft {
  return parseQuickAdd(input, {
    ...inputs,
    projects: [],
    tags: [],
  });
}

/** Falls back to UTC when the WebView cannot resolve an IANA time zone. */
export function resolveTimeZone(candidate: string | undefined): string {
  return candidate !== undefined && candidate.trim() !== "" ? candidate : "UTC";
}
