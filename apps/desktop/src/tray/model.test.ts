import { describe, expect, it } from "vitest";

import { trayMessages } from "./messages";
import {
  buildTrayMenu,
  elapsedSeconds,
  findRunningEntry,
  formatElapsed,
  runningProjectName,
  trayTitle,
} from "./model";
import type { RunningTimer, TrayProject } from "./model";

const messages = trayMessages.en;
const PROJECT_A = "4d1c2a3e-7b8f-4a6d-9c0e-5f6a7b8c9d0e";
const PROJECT_B = "9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d";
const ENTRY_ID = "11111111-2222-4333-8444-555555555555";
const START = "2026-05-01T09:00:00.000Z";

const projects: readonly TrayProject[] = [
  { id: PROJECT_A, name: "Website" },
  { id: PROJECT_B, name: "Mobile app" },
];

describe("findRunningEntry", () => {
  it("returns the entry that has not ended yet", () => {
    const running = findRunningEntry([
      { id: ENTRY_ID, projectId: PROJECT_A, startedAt: START, endedAt: "2026-05-01T10:00:00.000Z" },
      { id: PROJECT_B, projectId: PROJECT_B, startedAt: START, endedAt: null },
    ]);

    expect(running?.id).toBe(PROJECT_B);
  });

  it("prefers the most recently started running entry", () => {
    const running = findRunningEntry([
      { id: ENTRY_ID, projectId: null, startedAt: START, endedAt: null },
      {
        id: PROJECT_A,
        projectId: PROJECT_A,
        startedAt: "2026-05-01T09:30:00.000Z",
        endedAt: null,
      },
    ]);

    expect(running?.id).toBe(PROJECT_A);
  });

  it("returns null when no timer is running", () => {
    expect(
      findRunningEntry([
        {
          id: ENTRY_ID,
          projectId: null,
          startedAt: START,
          endedAt: "2026-05-01T10:00:00.000Z",
        },
      ]),
    ).toBeNull();
  });
});

describe("elapsedSeconds", () => {
  it("counts whole seconds between the start and now", () => {
    expect(elapsedSeconds(START, "2026-05-01T09:00:42.900Z")).toBe(42);
  });

  it("never goes negative and tolerates invalid instants", () => {
    expect(elapsedSeconds(START, "2026-05-01T08:00:00.000Z")).toBe(0);
    expect(elapsedSeconds("not-a-date", START)).toBe(0);
    expect(elapsedSeconds(START, "not-a-date")).toBe(0);
  });
});

describe("formatElapsed", () => {
  it("shows minutes and seconds under an hour", () => {
    expect(formatElapsed(0)).toBe("00:00");
    expect(formatElapsed(5)).toBe("00:05");
    expect(formatElapsed(65)).toBe("01:05");
    expect(formatElapsed(3_599)).toBe("59:59");
  });

  it("shows hours, minutes and seconds from an hour up", () => {
    expect(formatElapsed(3_600)).toBe("1:00:00");
    expect(formatElapsed(3_661)).toBe("1:01:01");
    expect(formatElapsed(36_000)).toBe("10:00:00");
  });

  it("clamps negative and non-finite values", () => {
    expect(formatElapsed(-5)).toBe("00:00");
    expect(formatElapsed(Number.NaN)).toBe("00:00");
    expect(formatElapsed(Number.POSITIVE_INFINITY)).toBe("00:00");
  });
});

describe("trayTitle", () => {
  it("is empty when no timer runs", () => {
    expect(trayTitle(null, START)).toBe("");
  });

  it("ticks the elapsed time while the timer runs", () => {
    const running: RunningTimer = { entryId: ENTRY_ID, projectId: PROJECT_A, startedAt: START };
    expect(trayTitle(running, "2026-05-01T09:01:02.000Z")).toBe("01:02");
  });
});

describe("runningProjectName", () => {
  it("finds the project of the running entry", () => {
    expect(
      runningProjectName(
        { entryId: ENTRY_ID, projectId: PROJECT_B, startedAt: START },
        projects,
        messages,
      ),
    ).toBe("Mobile app");
  });

  it("falls back when there is no project or it is not listed", () => {
    expect(runningProjectName(null, projects, messages)).toBe(messages.noProject);
    expect(
      runningProjectName(
        { entryId: ENTRY_ID, projectId: null, startedAt: START },
        projects,
        messages,
      ),
    ).toBe(messages.noProject);
    expect(
      runningProjectName(
        { entryId: ENTRY_ID, projectId: "aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee", startedAt: START },
        projects,
        messages,
      ),
    ).toBe(messages.noProject);
  });
});

describe("buildTrayMenu", () => {
  it("offers to start the timer and lists the projects when idle", () => {
    const menu = buildTrayMenu({ running: null, projects, messages });

    expect(menu.statusLabel).toBe(messages.idle);
    expect(menu.primaryLabel).toBe(messages.start);
    expect(menu.projectsLabel).toBe(messages.projects);
    expect(menu.noProjectsLabel).toBe(messages.noProjects);
    expect(menu.showLabel).toBe(messages.show);
    expect(menu.quitLabel).toBe(messages.quit);
    expect(menu.projects).toEqual([
      { id: PROJECT_A, name: "Website", running: false },
      { id: PROJECT_B, name: "Mobile app", running: false },
    ]);
  });

  it("marks the running project and offers to stop", () => {
    const menu = buildTrayMenu({
      running: { entryId: ENTRY_ID, projectId: PROJECT_B, startedAt: START },
      projects,
      messages,
    });

    expect(menu.statusLabel).toBe(`${messages.running}: Mobile app`);
    expect(menu.primaryLabel).toBe(messages.stop);
    expect(menu.projects.find((project) => project.id === PROJECT_B)?.running).toBe(true);
    expect(menu.projects.find((project) => project.id === PROJECT_A)?.running).toBe(false);
  });

  it("shows the no-project label when a timer runs outside any project", () => {
    const menu = buildTrayMenu({
      running: { entryId: ENTRY_ID, projectId: null, startedAt: START },
      projects,
      messages,
    });

    expect(menu.statusLabel).toBe(`${messages.running}: ${messages.noProject}`);
    expect(menu.primaryLabel).toBe(messages.stop);
  });
});
