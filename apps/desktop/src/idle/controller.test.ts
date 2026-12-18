import { afterEach, describe, expect, it, vi } from "vitest";
import type { Mock } from "vitest";

import { MemoryStorage } from "../test/memory-storage";
import type { RunningTimer } from "../tray/model";
import { createIdleController } from "./controller";
import { idleMessages } from "./messages";
import type { IdleApi, IdleSource } from "./model";
import { readIdleSettings, writeIdleSettings } from "./store";

const PROJECT = "4d1c2a3e-7b8f-4a6d-9c0e-5f6a7b8c9d0e";
const ENTRY = "11111111-2222-4333-8444-555555555555";
const OTHER_ENTRY = "66666666-7777-4888-8999-aaaaaaaaaaaa";
const START = "2026-05-01T09:00:00.000Z";
const LATE_START = "2026-05-01T09:10:00.000Z";
const AWAY_AT = "2026-05-01T09:13:00.000Z";
const RETURN_AT = "2026-05-01T09:15:00.000Z";
const messages = idleMessages.en;

const running: RunningTimer = { entryId: ENTRY, projectId: PROJECT, startedAt: START };
const runningLate: RunningTimer = { entryId: ENTRY, projectId: PROJECT, startedAt: LATE_START };
const otherRunning: RunningTimer = {
  entryId: OTHER_ENTRY,
  projectId: PROJECT,
  startedAt: START,
};

interface Harness {
  readonly api: {
    readonly runningTimer: Mock<IdleApi["runningTimer"]>;
    readonly stop: Mock<IdleApi["stop"]>;
  };
  readonly source: {
    readonly idleSeconds: Mock<IdleSource["idleSeconds"]>;
  };
  readonly storage: MemoryStorage;
  readonly controller: ReturnType<typeof createIdleController>;
  readonly setClock: (value: string) => void;
}

function harness(
  options: {
    readonly running?: RunningTimer | null;
    readonly idle?: number | null;
    readonly thresholdSeconds?: number;
  } = {},
): Harness {
  const storage = new MemoryStorage();
  writeIdleSettings(storage, { thresholdSeconds: options.thresholdSeconds ?? 720 });
  let clock = options.running?.startedAt ?? START;
  const api = {
    runningTimer: vi
      .fn<IdleApi["runningTimer"]>()
      .mockResolvedValue(options.running === undefined ? running : options.running),
    stop: vi.fn<IdleApi["stop"]>().mockResolvedValue(undefined),
  };
  const source = {
    idleSeconds: vi.fn<IdleSource["idleSeconds"]>().mockResolvedValue(options.idle ?? 0),
  };
  const controller = createIdleController({
    api,
    source,
    messages,
    storage,
    now: () => clock,
    intervalMs: 5_000,
  });
  return {
    api,
    source,
    storage,
    controller,
    setClock(value) {
      clock = value;
    },
  };
}

async function reachPrompt(target: Harness): Promise<void> {
  target.controller.start();
  await vi.advanceTimersByTimeAsync(0);
  target.setClock(AWAY_AT);
  target.source.idleSeconds.mockResolvedValue(780);
  await vi.advanceTimersByTimeAsync(5_000);
  target.setClock(RETURN_AT);
  target.source.idleSeconds.mockResolvedValue(0);
  await vi.advanceTimersByTimeAsync(5_000);
}

afterEach(() => {
  vi.useRealTimers();
});

describe("polling", () => {
  it("exposes the running timer without prompting below the threshold", async () => {
    vi.useFakeTimers();
    const target = harness({ idle: 100 });

    target.controller.start();
    await vi.advanceTimersByTimeAsync(0);

    expect(target.controller.getState()).toEqual({
      thresholdSeconds: 720,
      running,
      prompt: null,
      error: null,
      notice: null,
    });
    target.controller.stop();
  });

  it("records the idle start and prompts once the user returns", async () => {
    vi.useFakeTimers();
    const target = harness();
    target.controller.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(target.controller.getState().prompt).toBeNull();

    target.setClock(AWAY_AT);
    target.source.idleSeconds.mockResolvedValue(780);
    await vi.advanceTimersByTimeAsync(5_000);
    expect(target.controller.getState().prompt).toBeNull();

    target.setClock(RETURN_AT);
    target.source.idleSeconds.mockResolvedValue(0);
    await vi.advanceTimersByTimeAsync(5_000);

    expect(target.controller.getState().prompt).toEqual({
      entryId: ENTRY,
      entryStartedAt: START,
      idleStartedAt: "2026-05-01T09:00:00.000Z",
      returnedAt: RETURN_AT,
      idleSeconds: 900,
    });
    target.controller.stop();
  });

  it("clamps the idle start to the beginning of the running entry", async () => {
    vi.useFakeTimers();
    const target = harness({ running: runningLate, thresholdSeconds: 300 });

    await reachPrompt(target);

    expect(target.controller.getState().prompt).toEqual(
      expect.objectContaining({
        idleStartedAt: LATE_START,
        idleSeconds: 300,
      }),
    );
    target.controller.stop();
  });

  it("does not prompt when the idle overlap with the entry is below the threshold", async () => {
    vi.useFakeTimers();
    const target = harness({ running: runningLate });

    await reachPrompt(target);

    expect(target.controller.getState().prompt).toBeNull();
    target.controller.stop();
  });

  it("keeps the running timer and waits when the platform has no idle counter", async () => {
    vi.useFakeTimers();
    const target = harness({ idle: null });

    target.controller.start();
    await vi.advanceTimersByTimeAsync(0);

    expect(target.controller.getState()).toEqual(
      expect.objectContaining({ running, prompt: null, error: null }),
    );
    target.controller.stop();
  });

  it("clears a stale prompt when another entry starts running", async () => {
    vi.useFakeTimers();
    const target = harness();
    await reachPrompt(target);
    expect(target.controller.getState().prompt).not.toBeNull();

    target.api.runningTimer.mockResolvedValue(otherRunning);
    await vi.advanceTimersByTimeAsync(5_000);

    expect(target.controller.getState()).toMatchObject({
      running: otherRunning,
      prompt: null,
      notice: null,
    });
    target.controller.stop();
  });

  it("clears the prompt when the timer stops meanwhile", async () => {
    vi.useFakeTimers();
    const target = harness();
    await reachPrompt(target);

    target.api.runningTimer.mockResolvedValue(null);
    await vi.advanceTimersByTimeAsync(5_000);

    expect(target.controller.getState()).toMatchObject({ running: null, prompt: null });
    target.controller.stop();
  });

  it("reports a server failure without dropping the prompt", async () => {
    vi.useFakeTimers();
    const target = harness();
    await reachPrompt(target);
    target.api.runningTimer.mockRejectedValueOnce(new Error("offline"));

    await vi.advanceTimersByTimeAsync(5_000);

    expect(target.controller.getState().error).toBe(messages.loadFailed);
    expect(target.controller.getState().prompt).not.toBeNull();
    target.controller.stop();
  });
});

describe("handleDecision", () => {
  it("does nothing when there is no prompt", async () => {
    const target = harness();

    await target.controller.handleDecision("keep");

    expect(target.api.stop).not.toHaveBeenCalled();
    expect(target.controller.getState().notice).toBeNull();
  });

  it("keeps the idle time and leaves the timer running", async () => {
    vi.useFakeTimers();
    const target = harness();
    await reachPrompt(target);

    await target.controller.handleDecision("keep");

    expect(target.api.stop).not.toHaveBeenCalled();
    expect(target.controller.getState()).toMatchObject({
      running,
      prompt: null,
      notice: messages.keptStatus,
    });
    target.controller.stop();
  });

  it("discards by trimming the entry at the idle start", async () => {
    vi.useFakeTimers();
    const target = harness();
    await reachPrompt(target);

    await target.controller.handleDecision("discard");

    expect(target.api.stop).toHaveBeenCalledWith(ENTRY, "2026-05-01T09:00:00.000Z");
    expect(target.controller.getState()).toMatchObject({
      running: null,
      prompt: null,
      notice: messages.discardedStatus,
    });
    target.controller.stop();
  });

  it("keeps the prompt and reports a failed trim", async () => {
    vi.useFakeTimers();
    const target = harness();
    await reachPrompt(target);
    target.api.stop.mockRejectedValueOnce(new Error("offline"));

    await target.controller.handleDecision("discard");

    expect(target.controller.getState()).toMatchObject({
      running,
      error: messages.trimFailed,
    });
    expect(target.controller.getState().prompt).not.toBeNull();
    target.controller.stop();
  });
});

describe("threshold", () => {
  it("starts from the persisted threshold", () => {
    const target = harness({ thresholdSeconds: 300 });

    expect(target.controller.getState().thresholdSeconds).toBe(300);
  });

  it("saves a valid threshold and exposes it", () => {
    const target = harness();

    expect(target.controller.setThresholdSeconds(300)).toBe(true);

    expect(target.controller.getState().thresholdSeconds).toBe(300);
    expect(readIdleSettings(target.storage).thresholdSeconds).toBe(300);
  });

  it("rejects an invalid threshold without changing the stored value", () => {
    const target = harness();

    expect(target.controller.setThresholdSeconds(30)).toBe(false);

    expect(target.controller.getState().thresholdSeconds).toBe(720);
    expect(readIdleSettings(target.storage).thresholdSeconds).toBe(720);
  });
});

describe("start and stop", () => {
  it("polls once immediately and then on every interval", async () => {
    vi.useFakeTimers();
    const target = harness();

    target.controller.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(target.api.runningTimer).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(5_000);
    expect(target.api.runningTimer).toHaveBeenCalledTimes(2);
    target.controller.stop();
  });

  it("ignores a second start", async () => {
    vi.useFakeTimers();
    const target = harness();

    target.controller.start();
    target.controller.start();
    await vi.advanceTimersByTimeAsync(5_000);

    expect(target.api.runningTimer).toHaveBeenCalledTimes(2);
    target.controller.stop();
  });

  it("stops polling after stop", async () => {
    vi.useFakeTimers();
    const target = harness();
    target.controller.start();
    await vi.advanceTimersByTimeAsync(0);
    target.controller.stop();
    const calls = target.api.runningTimer.mock.calls.length;

    await vi.advanceTimersByTimeAsync(10_000);

    expect(target.api.runningTimer).toHaveBeenCalledTimes(calls);
  });
});

describe("subscribe", () => {
  it("notifies listeners on change and stops after unsubscribe", async () => {
    vi.useFakeTimers();
    const target = harness();
    const listener = vi.fn();
    const unsubscribe = target.controller.subscribe(listener);

    target.controller.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(listener).toHaveBeenCalled();

    unsubscribe();
    listener.mockClear();
    await vi.advanceTimersByTimeAsync(5_000);
    expect(listener).not.toHaveBeenCalled();
    target.controller.stop();
  });
});
