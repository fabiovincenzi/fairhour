import { afterEach, describe, expect, it, vi } from "vitest";
import type { Mock } from "vitest";

import type { TrayApi } from "./api";
import type { TrayBridge } from "./bridge";
import { createTrayController } from "./controller";
import { trayMessages } from "./messages";
import type { RunningTimer, TrayProject } from "./model";

const PROJECT_A = "4d1c2a3e-7b8f-4a6d-9c0e-5f6a7b8c9d0e";
const PROJECT_B = "9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d";
const ENTRY_A = "11111111-2222-4333-8444-555555555555";
const ENTRY_B = "66666666-7777-4888-8999-aaaaaaaaaaaa";
const START = "2026-05-01T09:00:00.000Z";
const messages = trayMessages.en;

const projects: readonly TrayProject[] = [
  { id: PROJECT_A, name: "Website" },
  { id: PROJECT_B, name: "Mobile app" },
];

const runningA: RunningTimer = { entryId: ENTRY_A, projectId: PROJECT_A, startedAt: START };
const runningB: RunningTimer = { entryId: ENTRY_B, projectId: PROJECT_B, startedAt: START };

interface Harness {
  readonly api: {
    readonly listProjects: Mock<TrayApi["listProjects"]>;
    readonly runningTimer: Mock<TrayApi["runningTimer"]>;
    readonly start: Mock<TrayApi["start"]>;
    readonly stop: Mock<TrayApi["stop"]>;
  };
  readonly bridge: {
    readonly sync: Mock<TrayBridge["sync"]>;
    readonly setTitle: Mock<TrayBridge["setTitle"]>;
    readonly reset: Mock<TrayBridge["reset"]>;
    readonly nextAction: Mock<TrayBridge["nextAction"]>;
  };
  readonly controller: ReturnType<typeof createTrayController>;
}

function harness(
  options: {
    readonly running?: RunningTimer | null;
    readonly projects?: readonly TrayProject[];
  } = {},
): Harness {
  const api = {
    listProjects: vi.fn<TrayApi["listProjects"]>().mockResolvedValue(options.projects ?? projects),
    runningTimer: vi.fn<TrayApi["runningTimer"]>().mockResolvedValue(options.running ?? null),
    start: vi.fn<TrayApi["start"]>().mockResolvedValue(runningA),
    stop: vi.fn<TrayApi["stop"]>().mockResolvedValue(undefined),
  };
  const bridge = {
    sync: vi.fn<TrayBridge["sync"]>().mockResolvedValue(undefined),
    setTitle: vi.fn<TrayBridge["setTitle"]>().mockResolvedValue(undefined),
    reset: vi.fn<TrayBridge["reset"]>().mockResolvedValue(undefined),
    nextAction: vi.fn<TrayBridge["nextAction"]>().mockResolvedValue(null),
  };
  const controller = createTrayController({ api, bridge, messages, now: () => START });
  return { api, bridge, controller };
}

afterEach(() => {
  vi.useRealTimers();
});

describe("refresh", () => {
  it("loads the projects and shows an idle menu and an empty title", async () => {
    const { api, bridge, controller } = harness();

    await controller.refresh();

    expect(api.listProjects).toHaveBeenCalledTimes(1);
    expect(api.runningTimer).toHaveBeenCalledTimes(1);
    expect(controller.getState()).toEqual({ projects, running: null, error: null });
    expect(bridge.sync).toHaveBeenCalledWith(
      expect.objectContaining({ primaryLabel: messages.start, statusLabel: messages.idle }),
    );
    expect(bridge.setTitle).toHaveBeenCalledWith("", messages.tooltip);
  });

  it("restores a running timer with its project and title", async () => {
    const { bridge, controller } = harness({ running: runningA });

    await controller.refresh();

    expect(controller.getState().running).toEqual(runningA);
    expect(bridge.sync).toHaveBeenCalledWith(
      expect.objectContaining({ primaryLabel: messages.stop }),
    );
    expect(bridge.setTitle).toHaveBeenCalledWith("00:00", "Website · 00:00");
  });

  it("reports a load failure without dropping the last state", async () => {
    const { api, controller } = harness();
    await controller.refresh();
    api.listProjects.mockRejectedValueOnce(new Error("offline"));

    await controller.refresh();

    expect(controller.getState().error).toBe(messages.loadFailed);
    expect(controller.getState().projects).toEqual(projects);
  });
});

describe("handleAction", () => {
  it("starts the first project when the toggle is pressed while idle", async () => {
    const { api, bridge, controller } = harness();
    await controller.refresh();

    await controller.handleAction({ kind: "toggle" });

    expect(api.start).toHaveBeenCalledWith(PROJECT_A, START);
    expect(controller.getState().running).toEqual(runningA);
    expect(bridge.sync).toHaveBeenLastCalledWith(
      expect.objectContaining({ primaryLabel: messages.stop }),
    );
  });

  it("stops the running timer when the toggle is pressed again", async () => {
    const { api, bridge, controller } = harness({ running: runningA });
    await controller.refresh();

    await controller.handleAction({ kind: "toggle" });

    expect(api.stop).toHaveBeenCalledWith(ENTRY_A, START);
    expect(controller.getState().running).toBeNull();
    expect(bridge.setTitle).toHaveBeenLastCalledWith("", messages.tooltip);
  });

  it("switches to another project by stopping first and then starting", async () => {
    const { api, controller } = harness({ running: runningA });
    await controller.refresh();
    api.start.mockResolvedValueOnce(runningB);

    await controller.handleAction({ kind: "project", projectId: PROJECT_B });

    expect(api.stop.mock.invocationCallOrder[0]).toBeLessThan(
      api.start.mock.invocationCallOrder[0] ?? 0,
    );
    expect(api.stop).toHaveBeenCalledWith(ENTRY_A, START);
    expect(api.start).toHaveBeenCalledWith(PROJECT_B, START);
    expect(controller.getState().running).toEqual(runningB);
  });

  it("does nothing when the running project is picked again", async () => {
    const { api, controller } = harness({ running: runningA });
    await controller.refresh();

    await controller.handleAction({ kind: "project", projectId: PROJECT_A });

    expect(api.stop).not.toHaveBeenCalled();
    expect(api.start).not.toHaveBeenCalled();
  });

  it("keeps the timer running when stopping fails", async () => {
    const { api, controller } = harness({ running: runningA });
    await controller.refresh();
    api.stop.mockRejectedValueOnce(new Error("offline"));

    await controller.handleAction({ kind: "toggle" });

    expect(controller.getState().running).toEqual(runningA);
    expect(controller.getState().error).toBe(messages.stopFailed);
    expect(api.start).not.toHaveBeenCalled();
  });

  it("reports a start failure", async () => {
    const { api, controller } = harness();
    await controller.refresh();
    api.start.mockRejectedValueOnce(new Error("offline"));

    await controller.handleAction({ kind: "toggle" });

    expect(controller.getState().running).toBeNull();
    expect(controller.getState().error).toBe(messages.startFailed);
  });
});

describe("start and stop", () => {
  it("ticks the menubar title while the timer runs", async () => {
    vi.useFakeTimers();
    let clock = START;
    const api = {
      listProjects: vi.fn<TrayApi["listProjects"]>().mockResolvedValue(projects),
      runningTimer: vi.fn<TrayApi["runningTimer"]>().mockResolvedValue(runningA),
      start: vi.fn<TrayApi["start"]>().mockResolvedValue(runningA),
      stop: vi.fn<TrayApi["stop"]>().mockResolvedValue(undefined),
    };
    const bridge = {
      sync: vi.fn<TrayBridge["sync"]>().mockResolvedValue(undefined),
      setTitle: vi.fn<TrayBridge["setTitle"]>().mockResolvedValue(undefined),
      reset: vi.fn<TrayBridge["reset"]>().mockResolvedValue(undefined),
      nextAction: vi.fn<TrayBridge["nextAction"]>().mockResolvedValue(null),
    };
    const controller = createTrayController({
      api,
      bridge,
      messages,
      now: () => clock,
      intervalMs: 1_000,
    });

    controller.start();
    await vi.advanceTimersByTimeAsync(0);
    clock = "2026-05-01T09:00:01.000Z";
    await vi.advanceTimersByTimeAsync(1_000);

    expect(bridge.setTitle).toHaveBeenLastCalledWith("00:01", "Website · 00:01");
    controller.stop();
  });

  it("applies an action the user picked in the menu", async () => {
    vi.useFakeTimers();
    const { api, bridge, controller } = harness();
    bridge.nextAction.mockResolvedValueOnce({ kind: "toggle" });

    controller.start();
    await vi.advanceTimersByTimeAsync(1_000);

    expect(api.start).toHaveBeenCalledWith(PROJECT_A, START);
    controller.stop();
  });

  it("stops polling after stop and returns the tray to idle", async () => {
    vi.useFakeTimers();
    const { bridge, controller } = harness();
    await controller.refresh();

    controller.start();
    await vi.advanceTimersByTimeAsync(1_000);
    controller.stop();
    const calls = bridge.nextAction.mock.calls.length;
    await vi.advanceTimersByTimeAsync(5_000);

    expect(bridge.nextAction).toHaveBeenCalledTimes(calls);
    expect(bridge.reset).toHaveBeenCalledTimes(1);
  });

  it("ignores a second start", async () => {
    vi.useFakeTimers();
    const { bridge, controller } = harness();

    controller.start();
    controller.start();
    await vi.advanceTimersByTimeAsync(1_000);

    expect(bridge.nextAction).toHaveBeenCalledTimes(1);
    controller.stop();
  });

  it("re-syncs with the server so a timer started elsewhere shows up", async () => {
    vi.useFakeTimers();
    const { api, controller } = harness();
    api.runningTimer.mockResolvedValueOnce(null).mockResolvedValue(runningB);

    controller.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(controller.getState().running).toBeNull();

    await vi.advanceTimersByTimeAsync(15_000);

    expect(api.runningTimer).toHaveBeenCalledTimes(2);
    expect(controller.getState().running).toEqual(runningB);
    controller.stop();
  });
});

describe("subscribe", () => {
  it("notifies listeners on change and stops after unsubscribe", async () => {
    const { controller } = harness();
    const listener = vi.fn();
    const unsubscribe = controller.subscribe(listener);

    await controller.refresh();
    expect(listener).toHaveBeenCalled();

    unsubscribe();
    listener.mockClear();
    await controller.refresh();
    expect(listener).not.toHaveBeenCalled();
  });
});
