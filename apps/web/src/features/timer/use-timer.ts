"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  createContext,
  createElement,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

import { openTimerChannel, type TimerBroadcaster } from "./timer-sync";
import {
  elapsedSeconds,
  newOptimisticEntryId,
  optimisticTimerEntry,
  stripTimerTitle,
  timerTitle,
} from "./timer-state";
import type { TimerEntry, TimerStartInput } from "./types";
import { useTRPC } from "../../lib/trpc/client";

export const TIMER_POLL_INTERVAL_MS = 30_000;
const CLOCK_TICK_MS = 1000;

function useNow(active: boolean): number {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!active) return;
    setNow(Date.now());
    const interval = setInterval(() => {
      setNow(Date.now());
    }, CLOCK_TICK_MS);
    return () => {
      clearInterval(interval);
    };
  }, [active]);

  return now;
}

export interface TimerController {
  readonly entry: TimerEntry | null;
  readonly elapsedSeconds: bigint;
  readonly isLoading: boolean;
  readonly isStarting: boolean;
  readonly isStopping: boolean;
  readonly errors: readonly unknown[];
  readonly start: (input?: TimerStartInput) => void;
  readonly stop: () => void;
}

/**
 * The single running timer for the signed-in user. Reads the server state on mount, polls and
 * refetches on focus, applies start/stop optimistically, rolls back on failure, and tells the
 * other tabs to refresh through BroadcastChannel.
 */
function useTimerController(): TimerController {
  const trpc = useTRPC();
  const queryClient = useQueryClient();
  const timerKey = useMemo(() => trpc.timer.current.queryKey(), [trpc]);
  const channelRef = useRef<TimerBroadcaster | null>(null);

  const query = useQuery({
    ...trpc.timer.current.queryOptions(),
    staleTime: 0,
    refetchInterval: TIMER_POLL_INTERVAL_MS,
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
  });

  useEffect(() => {
    const channel = openTimerChannel(() => {
      void queryClient.invalidateQueries({ queryKey: timerKey });
    });
    channelRef.current = channel;
    return () => {
      channelRef.current = null;
      channel.close();
    };
  }, [queryClient, timerKey]);

  const startMutation = useMutation(
    trpc.timer.start.mutationOptions({
      onMutate: async (input) => {
        await queryClient.cancelQueries({ queryKey: timerKey });
        const previous = queryClient.getQueryData<TimerEntry | null>(timerKey);
        queryClient.setQueryData(
          timerKey,
          optimisticTimerEntry(input, new Date().toISOString(), newOptimisticEntryId()),
        );
        return { previous };
      },
      onError: (_error, _input, context) => {
        if (context?.previous !== undefined) {
          queryClient.setQueryData(timerKey, context.previous);
        }
        void queryClient.invalidateQueries({ queryKey: timerKey });
      },
      onSuccess: (result) => {
        queryClient.setQueryData(timerKey, result.entry);
        channelRef.current?.notify();
        void queryClient.invalidateQueries({ queryKey: trpc.entries.pathKey() });
      },
    }),
  );

  const stopMutation = useMutation(
    trpc.timer.stop.mutationOptions({
      onMutate: async () => {
        await queryClient.cancelQueries({ queryKey: timerKey });
        const previous = queryClient.getQueryData<TimerEntry | null>(timerKey);
        queryClient.setQueryData(timerKey, null);
        return { previous };
      },
      onError: (_error, _input, context) => {
        if (context?.previous !== undefined) {
          queryClient.setQueryData(timerKey, context.previous);
        }
        void queryClient.invalidateQueries({ queryKey: timerKey });
      },
      onSuccess: () => {
        queryClient.setQueryData(timerKey, null);
        channelRef.current?.notify();
        void queryClient.invalidateQueries({ queryKey: trpc.entries.pathKey() });
      },
    }),
  );

  const entry = query.data ?? null;
  const running = entry !== null && entry.endedAt === null;
  const now = useNow(running);
  const elapsed = entry === null ? 0n : elapsedSeconds(entry.startedAt, now);

  const baseTitleRef = useRef<string | null>(null);
  const appliedTitleRef = useRef<string | null>(null);

  useEffect(() => {
    const current = document.title;
    let base = baseTitleRef.current;
    if (base === null || appliedTitleRef.current === null || current !== appliedTitleRef.current) {
      base = stripTimerTitle(current);
      baseTitleRef.current = base;
    }

    if (!running) {
      if (appliedTitleRef.current !== null) {
        document.title = base;
        appliedTitleRef.current = null;
      }
      return;
    }

    const next = timerTitle(elapsed, base);
    appliedTitleRef.current = next;
    document.title = next;
  });

  useEffect(
    () => () => {
      if (appliedTitleRef.current !== null) {
        document.title = baseTitleRef.current ?? stripTimerTitle(document.title);
        appliedTitleRef.current = null;
      }
    },
    [],
  );

  function start(input: TimerStartInput = {}): void {
    if (startMutation.isPending) return;
    startMutation.mutate(input);
  }

  function stop(): void {
    if (startMutation.isPending || stopMutation.isPending) return;
    const current = queryClient.getQueryData<TimerEntry | null>(timerKey) ?? null;
    if (current === null) return;
    stopMutation.mutate({ entryId: current.id });
  }

  return {
    entry,
    elapsedSeconds: elapsed,
    isLoading: query.isLoading,
    isStarting: startMutation.isPending,
    isStopping: stopMutation.isPending,
    errors: [query.error, startMutation.error, stopMutation.error],
    start,
    stop,
  };
}

const TimerContext = createContext<TimerController | null>(null);

/** Shares one timer controller (query, mutations, title) across every consumer in the app shell. */
export function TimerProvider({ children }: { readonly children: ReactNode }) {
  const timer = useTimerController();
  return createElement(TimerContext.Provider, { value: timer }, children);
}

/** The shared timer controller; must be called below a `TimerProvider`. */
export function useTimer(): TimerController {
  const timer = useContext(TimerContext);
  if (timer === null) throw new Error("useTimer must be used within a TimerProvider");
  return timer;
}
