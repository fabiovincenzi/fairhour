import { describe, expect, it } from "vitest";

import {
  addDays,
  formatDateTimeLocalValue,
  formatDayHeading,
  formatTime,
  localDateOfInstant,
  localDatePartsOfInstant,
  localMinutesOfInstant,
  parseDate,
  parseDateTimeLocalValue,
  parseLocalDateTimeValue,
  startOfWeek,
  weekDates,
  zonedDateTimeToInstant,
} from "./time";

describe("local dates and weeks", () => {
  it("parses only valid calendar dates", () => {
    expect(parseDate("2026-03-29")).toEqual({ year: 2026, month: 3, day: 29 });
    expect(parseDate("2026-02-30")).toBeNull();
    expect(parseDate("2026-1-1")).toBeNull();
  });

  it("adds days across month and year boundaries", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2024-02-28", 1)).toBe("2024-02-29");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
  });

  it("starts weeks on Monday and lists seven dates", () => {
    expect(startOfWeek("2026-01-05")).toBe("2026-01-05");
    expect(startOfWeek("2026-01-11")).toBe("2026-01-05");
    expect(startOfWeek("2026-01-07")).toBe("2026-01-05");
    expect(weekDates("2026-01-05")).toEqual([
      "2026-01-05",
      "2026-01-06",
      "2026-01-07",
      "2026-01-08",
      "2026-01-09",
      "2026-01-10",
      "2026-01-11",
    ]);
  });
});

describe("time zone conversions", () => {
  it("resolves the local date across midnight", () => {
    const instant = "2026-03-28T23:30:00.000Z";
    expect(localDateOfInstant(instant, "Europe/Rome")).toBe("2026-03-29");
    expect(localDateOfInstant(instant, "America/Los_Angeles")).toBe("2026-03-28");
  });

  it("converts local wall-clock time to UTC in winter and summer", () => {
    expect(zonedDateTimeToInstant("2026-01-15", 9 * 60, "Europe/Rome")).toBe(
      "2026-01-15T08:00:00.000Z",
    );
    expect(zonedDateTimeToInstant("2026-07-15", 9 * 60, "Europe/Rome")).toBe(
      "2026-07-15T07:00:00.000Z",
    );
    expect(zonedDateTimeToInstant("2026-07-15", 9 * 60, "America/New_York")).toBe(
      "2026-07-15T13:00:00.000Z",
    );
  });

  it("rounds minutes past midnight to the next local day", () => {
    expect(zonedDateTimeToInstant("2026-01-15", 1500, "UTC")).toBe("2026-01-16T01:00:00.000Z");
  });

  it("handles daylight-saving gaps and repeated hours", () => {
    expect(zonedDateTimeToInstant("2026-03-29", 2 * 60 + 30, "Europe/Rome")).toBe(
      "2026-03-29T01:30:00.000Z",
    );
    expect(localDatePartsOfInstant("2026-03-29T01:30:00.000Z", "Europe/Rome").hour).toBe(3);
    expect(zonedDateTimeToInstant("2026-10-25", 2 * 60 + 30, "Europe/Rome")).toBe(
      "2026-10-25T00:30:00.000Z",
    );
  });

  it("reads local minutes of an instant", () => {
    expect(localMinutesOfInstant("2026-01-15T08:45:00.000Z", "Europe/Rome")).toBe(9 * 60 + 45);
  });
});

describe("datetime-local helpers", () => {
  it("formats and parses values in the user's time zone", () => {
    const value = formatDateTimeLocalValue("2026-01-15T08:30:05.000Z", "Europe/Rome", {
      seconds: true,
    });
    expect(value).toBe("2026-01-15T09:30:05");
    expect(parseLocalDateTimeValue(value, "Europe/Rome")).toBe("2026-01-15T08:30:05.000Z");
    expect(parseDateTimeLocalValue("2026-01-15T09:30")).toEqual({
      date: "2026-01-15",
      hour: 9,
      minute: 30,
      second: 0,
    });
  });

  it("rejects malformed values", () => {
    expect(parseDateTimeLocalValue("not-a-date")).toBeNull();
    expect(parseDateTimeLocalValue("2026-02-30T10:00")).toBeNull();
    expect(parseDateTimeLocalValue("2026-01-15T24:00")).toBeNull();
    expect(parseLocalDateTimeValue("", "UTC")).toBeNull();
  });

  it("formats localized times and headings", () => {
    expect(formatTime("2026-01-15T08:30:00.000Z", "Europe/Rome", "en")).toBe("09:30");
    expect(formatDayHeading("2026-01-05", "en")).toContain("Monday");
  });
});
