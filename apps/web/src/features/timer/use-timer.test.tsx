// @vitest-environment jsdom

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { TimerProvider, useTimer } from "./use-timer";
import type { TimerEntry } from "./types";

const mocks = vi.hoisted(() => ({
  current: vi.fn<() => Promise<TimerEntry | null>>(),
  start: vi.fn<(input: unknown) => Promise<MutationResult>>(),
  stop: vi.fn<(input: unknown) => Promise<MutationResult>>(),
}));

vi.mock("../../lib/trpc/client", () => {
  const trpc = {
    timer: {
      current: {
        queryKey: () => ["timer", "current"],
        queryOptions: () => ({
          queryKey: ["timer", "current"],
          queryFn: () => mocks.current(),
        }),
      },
      start: {
        mutationOptions: (options: Record<string, unknown>) => ({
          mutationKey: ["timer", "start"],
          mutationFn: (input: unknown) => mocks.start(input),
          ...options,
        }),
      },
      stop: {
        mutationOptions: (options: Record<string, unknown>) => ({
          mutationKey: ["timer", "stop"],
          mutationFn: (input: unknown) => mocks.stop(input),
          ...options,
        }),
      },
    },
    entries: {
      pathKey: () => ["entries"],
    },
  };
  return { useTRPC: () => trpc };
});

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

function makeEntry(overrides: Partial<TimerEntry> = {}): TimerEntry {
  return {
    id: "entry-1",
    workspaceId: "workspace-1",
    userId: "user-1",
    projectId: null,
    taskId: null,
    description: "Work",
    startedAt: "2026-01-01T10:00:00.000Z",
    endedAt: null,
    durationSeconds: "0",
    billable: true,
    source: "web",
    tagIds: [],
    createdAt: "2026-01-01T10:00:00.000Z",
    updatedAt: "2026-01-01T10:00:00.000Z",
    createdBy: null,
    updatedBy: null,
    deletedAt: null,
    deletedBy: null,
    ...overrides,
  };
}

interface MutationResult {
  readonly entry: TimerEntry;
  readonly warnings: readonly never[];
}

function deferred<T>() {
  let resolve: (value: T) => void = () => undefined;
  let reject: (reason?: unknown) => void = () => undefined;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: Infinity },
      mutations: { retry: false },
    },
  });
}

function wrapperFor(queryClient: QueryClient) {
  return function Wrapper({ children }: { readonly children: ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>
        <TimerProvider>{children}</TimerProvider>
      </QueryClientProvider>
    );
  };
}

beforeEach(() => {
  document.title = "Dashboard";
  vi.stubGlobal("BroadcastChannel", FakeBroadcastChannel);
  mocks.current.mockReset();
  mocks.start.mockReset();
  mocks.stop.mockReset();
});

afterEach(() => {
  cleanup();
  FakeBroadcastChannel.instances = [];
  vi.unstubAllGlobals();
});

describe("useTimer", () => {
  it("loads the running timer on mount and prefixes the document title with its time", async () => {
    const running = makeEntry({
      startedAt: new Date(Date.now() - 65_000).toISOString(),
    });
    mocks.current.mockResolvedValue(running);

    const { result } = renderHook(() => useTimer(), {
      wrapper: wrapperFor(createQueryClient()),
    });

    await waitFor(() => {
      expect(result.current.entry?.id).toBe(running.id);
    });
    expect(result.current.elapsedSeconds).toBeGreaterThanOrEqual(65n);
    expect(document.title).toMatch(/^0:01:\d{2} · Dashboard$/);
  });

  it("shows a started timer optimistically and reconciles with the server response", async () => {
    mocks.current.mockResolvedValue(null);
    const pending = deferred<MutationResult>();
    mocks.start.mockReturnValue(pending.promise);

    const { result } = renderHook(() => useTimer(), {
      wrapper: wrapperFor(createQueryClient()),
    });
    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    act(() => {
      result.current.start({ description: "Optimistic" });
    });
    await waitFor(() => {
      expect(result.current.entry?.description).toBe("Optimistic");
    });
    expect(result.current.entry?.endedAt).toBeNull();
    expect(result.current.isStarting).toBe(true);
    expect(mocks.start).toHaveBeenCalledWith({ description: "Optimistic" });

    const server = makeEntry({ id: "server-1", description: "Optimistic" });
    await act(async () => {
      pending.resolve({ entry: server, warnings: [] });
      await pending.promise;
    });

    await waitFor(() => {
      expect(result.current.entry?.id).toBe("server-1");
      expect(result.current.isStarting).toBe(false);
    });
    expect(latestChannel().posted).toContainEqual({ type: "timer-changed" });
  });

  it("clears the timer optimistically on stop and sends the running entry id", async () => {
    const running = makeEntry();
    mocks.current.mockResolvedValue(running);
    const pending = deferred<MutationResult>();
    mocks.stop.mockReturnValue(pending.promise);

    const { result } = renderHook(() => useTimer(), {
      wrapper: wrapperFor(createQueryClient()),
    });
    await waitFor(() => {
      expect(result.current.entry?.id).toBe(running.id);
    });

    act(() => {
      result.current.stop();
    });
    await waitFor(() => {
      expect(result.current.entry).toBeNull();
    });
    expect(result.current.isStopping).toBe(true);
    expect(mocks.stop).toHaveBeenCalledWith({ entryId: running.id });

    await act(async () => {
      pending.resolve({
        entry: makeEntry({
          id: running.id,
          endedAt: "2026-01-01T11:00:00.000Z",
          durationSeconds: "3600",
        }),
        warnings: [],
      });
      await pending.promise;
    });

    await waitFor(() => {
      expect(result.current.isStopping).toBe(false);
    });
    expect(result.current.entry).toBeNull();
    expect(latestChannel().posted).toContainEqual({ type: "timer-changed" });
  });

  it("rolls back the optimistic timer when the server rejects start", async () => {
    mocks.current.mockResolvedValue(null);
    const pending = deferred<MutationResult>();
    mocks.start.mockReturnValue(pending.promise);
    const failure = new Error("start failed");

    const { result } = renderHook(() => useTimer(), {
      wrapper: wrapperFor(createQueryClient()),
    });
    await waitFor(() => {
      expect(result.current.isLoading).toBe(false);
    });

    act(() => {
      result.current.start({ description: "Will fail" });
    });
    await waitFor(() => {
      expect(result.current.entry?.description).toBe("Will fail");
    });

    await act(async () => {
      pending.reject(failure);
      await pending.promise.catch(() => undefined);
    });

    await waitFor(() => {
      expect(result.current.entry).toBeNull();
      expect(result.current.isStarting).toBe(false);
    });
    expect(result.current.errors).toContain(failure);
  });

  it("restores the running timer when the server rejects stop", async () => {
    const running = makeEntry();
    mocks.current.mockResolvedValue(running);
    const pending = deferred<MutationResult>();
    mocks.stop.mockReturnValue(pending.promise);
    const failure = new Error("stop failed");

    const { result } = renderHook(() => useTimer(), {
      wrapper: wrapperFor(createQueryClient()),
    });
    await waitFor(() => {
      expect(result.current.entry?.id).toBe(running.id);
    });

    act(() => {
      result.current.stop();
    });
    await waitFor(() => {
      expect(result.current.entry).toBeNull();
    });

    await act(async () => {
      pending.reject(failure);
      await pending.promise.catch(() => undefined);
    });

    await waitFor(() => {
      expect(result.current.entry?.id).toBe(running.id);
      expect(result.current.isStopping).toBe(false);
    });
    expect(result.current.errors).toContain(failure);
  });

  it("refetches when another tab broadcasts a timer change", async () => {
    mocks.current.mockResolvedValueOnce(makeEntry()).mockResolvedValueOnce(null);

    const { result } = renderHook(() => useTimer(), {
      wrapper: wrapperFor(createQueryClient()),
    });
    await waitFor(() => {
      expect(result.current.entry?.id).toBe("entry-1");
    });

    act(() => {
      latestChannel().emit({ type: "timer-changed" });
    });

    await waitFor(() => {
      expect(result.current.entry).toBeNull();
    });
    expect(mocks.current).toHaveBeenCalledTimes(2);
  });

  it("refetches when the window regains focus", async () => {
    mocks.current.mockResolvedValueOnce(makeEntry()).mockResolvedValueOnce(null);

    const { result } = renderHook(() => useTimer(), {
      wrapper: wrapperFor(createQueryClient()),
    });
    await waitFor(() => {
      expect(result.current.entry?.id).toBe("entry-1");
    });

    act(() => {
      window.dispatchEvent(new Event("visibilitychange"));
    });

    await waitFor(() => {
      expect(result.current.entry).toBeNull();
    });
    expect(mocks.current).toHaveBeenCalledTimes(2);
  });
});
