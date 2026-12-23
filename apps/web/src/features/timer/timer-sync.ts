export const TIMER_CHANNEL_NAME = "fairhour.timer";

export interface TimerSyncMessage {
  readonly type: "timer-changed";
}

export interface TimerBroadcaster {
  notify(): void;
  close(): void;
}

export function isTimerSyncMessage(value: unknown): value is TimerSyncMessage {
  return (
    typeof value === "object" && value !== null && "type" in value && value.type === "timer-changed"
  );
}

/**
 * Open the BroadcastChannel used to tell other tabs that the timer changed. The returned
 * broadcaster is a no-op when the browser has no BroadcastChannel support.
 */
export function openTimerChannel(onChange: () => void): TimerBroadcaster {
  const Channel = (globalThis as { BroadcastChannel?: typeof BroadcastChannel }).BroadcastChannel;
  if (Channel === undefined) {
    const noop = (): void => undefined;
    return { notify: noop, close: noop };
  }

  const channel = new Channel(TIMER_CHANNEL_NAME);
  channel.onmessage = (event: MessageEvent<unknown>) => {
    if (isTimerSyncMessage(event.data)) onChange();
  };

  return {
    notify() {
      channel.postMessage({ type: "timer-changed" } satisfies TimerSyncMessage);
    },
    close() {
      channel.onmessage = null;
      channel.close();
    },
  };
}
