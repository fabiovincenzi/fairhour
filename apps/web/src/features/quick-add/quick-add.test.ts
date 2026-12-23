import { describe, expect, it } from "vitest";

import {
  buildQuickAddEntry,
  formatQuickAddDate,
  hasQuickAddErrors,
  parseQuickAddInput,
  planQuickAddTags,
  quickAddParserLocale,
  quickAddProjects,
} from "./quick-add";

const context = {
  now: "2026-05-01T09:00:00Z",
  timeZone: "Europe/Rome",
  locale: "en",
  projects: [{ id: "project-1", name: "Website", clientName: "Acme" }],
  tags: ["meeting", "Design"],
};

describe("quickAddParserLocale", () => {
  it("uses Italian for Italian locales and English for every other locale", () => {
    expect(quickAddParserLocale("it")).toBe("it");
    expect(quickAddParserLocale("it-IT")).toBe("it");
    expect(quickAddParserLocale("en")).toBe("en");
    expect(quickAddParserLocale("pt-BR")).toBe("en");
  });
});

describe("formatQuickAddDate", () => {
  it("includes the weekday, month, day and year", () => {
    expect(formatQuickAddDate("2026-04-30", "en")).toContain("2026");
    expect(formatQuickAddDate("2026-04-30", "en")).toContain("April");
    expect(formatQuickAddDate("not-a-date", "en")).toBe("not-a-date");
  });
});

describe("quickAddProjects", () => {
  it("adds the client name to each project", () => {
    expect(
      quickAddProjects(
        [
          { id: "p1", name: "Website", clientId: "c1" },
          { id: "p2", name: "Internal", clientId: "missing" },
        ],
        [{ id: "c1", name: "Acme" }],
      ),
    ).toEqual([
      { id: "p1", name: "Website", clientName: "Acme" },
      { id: "p2", name: "Internal", clientName: "" },
    ]);
  });
});

describe("parseQuickAddInput", () => {
  it("matches a client name and parses the duration and date", () => {
    const draft = parseQuickAddInput("2h design Acme yesterday #meeting", context);

    expect(draft.projectId).toBe("project-1");
    expect(draft.durationSeconds).toBe(7200n);
    expect(draft.date).toBe("2026-04-30");
    expect(draft.tags).toEqual(["meeting"]);
    expect(draft.description).toBe("design");
    expect(draft.confidence).toBe("high");
  });

  it("uses the Italian keywords for an Italian locale", () => {
    const draft = parseQuickAddInput("1h scrittura ieri", { ...context, locale: "it" });

    expect(draft.durationSeconds).toBe(3600n);
    expect(draft.date).toBe("2026-04-30");
    expect(draft.description).toBe("scrittura");
  });
});

describe("buildQuickAddEntry", () => {
  it("starts a duration-only draft at 09:00 local time on the parsed date", () => {
    const draft = parseQuickAddInput("2h design 2026-05-01", context);
    const plan = buildQuickAddEntry(draft, context.timeZone);

    expect(plan).toEqual({
      startedAt: "2026-05-01T07:00:00.000Z",
      endedAt: "2026-05-01T09:00:00Z",
      durationSeconds: 7200n,
    });
  });

  it("keeps the instants of a time range", () => {
    const draft = parseQuickAddInput("9:00-10:15 standup 2026-05-01", context);
    const plan = buildQuickAddEntry(draft, context.timeZone);

    expect(plan).toEqual({
      startedAt: "2026-05-01T07:00:00Z",
      endedAt: "2026-05-01T08:15:00Z",
      durationSeconds: 4500n,
    });
  });

  it("returns null when the draft has no usable duration", () => {
    const missing = parseQuickAddInput("banana", context);
    expect(buildQuickAddEntry(missing, context.timeZone)).toBeNull();
    expect(hasQuickAddErrors(missing)).toBe(true);

    const zero = parseQuickAddInput("0m banana", context);
    expect(buildQuickAddEntry(zero, context.timeZone)).toBeNull();
    expect(hasQuickAddErrors(zero)).toBe(true);
  });

  it("accepts warnings", () => {
    const draft = parseQuickAddInput("3-4 meeting", context);
    expect(hasQuickAddErrors(draft)).toBe(false);
    expect(buildQuickAddEntry(draft, context.timeZone)).not.toBeNull();
  });
});

describe("planQuickAddTags", () => {
  it("matches existing tags case-insensitively and lists missing names", () => {
    expect(
      planQuickAddTags(
        ["MEETING", "new", "Design", "new"],
        [
          { id: "tag-1", name: "meeting" },
          { id: "tag-2", name: "design" },
        ],
      ),
    ).toEqual({
      existingIds: ["tag-1", "tag-2"],
      missingNames: ["new"],
    });
  });
});
