// @vitest-environment jsdom

import { afterEach, describe, expect, it, vi } from "vitest";

import {
  isTimerSyncMessage,
  openTimerChannel,
  TIMER_CHANNEL_NAME,
  type TimerBroadcaster,
} from "./timer-sync";

class FakeBroadcastChannel {
  static instances: FakeBroadcastChannel[] = [];

  readonly name: string;
  onmessage: ((event: MessageEvent<unknown>) => void) | null = null;
  readonly posted: unknown[] = [];
  closed = false;

  constructor(name: string) {
    this.name = name;
    FakeBroadcastChannel.instances.push(this);
  }

  postMessage(data: unknown): void {
    this.posted.push(data);
  }

  close(): void {
    this.closed = true;
  }

  emit(data: unknown): void {
    this.onmessage?.(new MessageEvent("message", { data }));
  }
}

function latestChannel(): FakeBroadcastChannel {
  const channel = FakeBroadcastChannel.instances.at(-1);
  if (channel === undefined) throw new Error("No BroadcastChannel was opened");
  return channel;
}

afterEach(() => {
  FakeBroadcastChannel.instances = [];
  vi.unstubAllGlobals();
});

describe("isTimerSyncMessage", () => {
  it("accepts only timer change messages", () => {
    expect(isTimerSyncMessage({ type: "timer-changed" })).toBe(true);
    expect(isTimerSyncMessage({ type: "other" })).toBe(false);
    expect(isTimerSyncMessage(null)).toBe(false);
    expect(isTimerSyncMessage("timer-changed")).toBe(false);
  });
});

describe("openTimerChannel", () => {
  it("is a no-op without BroadcastChannel support", () => {
    vi.stubGlobal("BroadcastChannel", undefined);
    const onChange = vi.fn();
    const channel: TimerBroadcaster = openTimerChannel(onChange);
    expect(() => {
      channel.notify();
      channel.close();
    }).not.toThrow();
    expect(onChange).not.toHaveBeenCalled();
  });

  it("broadcasts changes and notifies on valid messages from other tabs", () => {
    vi.stubGlobal("BroadcastChannel", FakeBroadcastChannel);
    const onChange = vi.fn();
    const channel = openTimerChannel(onChange);
    const fake = latestChannel();

    expect(fake.name).toBe(TIMER_CHANNEL_NAME);

    channel.notify();
    expect(fake.posted).toEqual([{ type: "timer-changed" }]);

    fake.emit({ type: "timer-changed" });
    expect(onChange).toHaveBeenCalledTimes(1);

    fake.emit({ type: "something-else" });
    expect(onChange).toHaveBeenCalledTimes(1);

    channel.close();
    expect(fake.onmessage).toBeNull();
    expect(fake.closed).toBe(true);
  });
});
