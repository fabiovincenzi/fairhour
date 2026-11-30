/** Deterministic fallback when no valid time-zone cookie exists. */
export const fallbackTimeZone = "UTC";

/**
 * Every IANA time zone the runtime knows, plus UTC and the fallback, sorted and without
 * duplicates. The list is offered by the time-zone switcher and validated in the server action.
 */
export function listTimeZones(): readonly string[] {
  const supported =
    typeof Intl.supportedValuesOf === "function" ? Intl.supportedValuesOf("timeZone") : [];
  return [...new Set([fallbackTimeZone, ...supported])].sort((a, b) => a.localeCompare(b, "en"));
}

/** True when `value` is an IANA time zone the runtime can format with. */
export function isValidTimeZone(value: string): boolean {
  if (value === "") return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}
