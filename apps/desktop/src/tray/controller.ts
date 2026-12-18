import type { TrayApi } from "./api";
import type { TrayBridge } from "./bridge";
import type { TrayMessages } from "./messages";
import { buildTrayMenu, runningProjectName, trayTitle } from "./model";
import type { RunningTimer, TrayAction, TrayProject } from "./model";

/** The observable state of the tray timer. */
export interface TraySnapshot {
  readonly projects: readonly TrayProject[];
  readonly running: RunningTimer | null;
  readonly error: string | null;
}

export interface TrayControllerOptions {
  readonly api: TrayApi;
  readonly bridge: TrayBridge;
  readonly messages: TrayMessages;
  readonly now?: () => string;
  readonly intervalMs?: number;
  readonly refreshIntervalMs?: number;
}

/** Drives the native tray: loads projects, reacts to menu actions and ticks the menubar title. */
export interface TrayController {
  /** Loads the projects and the running timer, refreshing the menu and the title. */
  refresh(): Promise<void>;
  /** Applies one menu action (start, stop or switch project). */
  handleAction(action: TrayAction): Promise<void>;
  /** Starts ticking the title and polling the native menu for actions. */
  start(): void;
  stop(): void;
  getState(): TraySnapshot;
  subscribe(listener: () => void): () => void;
}

/**
 * Keeps the tray and the server in sync. The server is the source of truth: a start, stop or
 * switch goes through the REST API first, then the menu and the title follow the new state.
 */
export function createTrayController({
  api,
  bridge,
  messages,
  now = () => new Date().toISOString(),
  intervalMs = 1_000,
  refreshIntervalMs = 15_000,
}: TrayControllerOptions): TrayController {
  let snapshot: TraySnapshot = { projects: [], running: null, error: null };
  let selectedProjectId: string | null = null;
  let busy = false;
  let timer: ReturnType<typeof setInterval> | null = null;
  let ticksSinceRefresh = 0;
  const ticksPerRefresh = Math.max(1, Math.round(refreshIntervalMs / intervalMs));
  const listeners = new Set<() => void>();

  function update(patch: Partial<TraySnapshot>): void {
    snapshot = { ...snapshot, ...patch };
    for (const listener of listeners) listener();
  }

  async function syncMenu(): Promise<void> {
    await bridge.sync(
      buildTrayMenu({ running: snapshot.running, projects: snapshot.projects, messages }),
    );
  }

  async function syncTitle(): Promise<void> {
    const title = trayTitle(snapshot.running, now());
    const tooltip =
      snapshot.running === null
        ? messages.tooltip
        : `${runningProjectName(snapshot.running, snapshot.projects, messages)} · ${title}`;
    await bridge.setTitle(title, tooltip);
  }

  function toggleProject(): string | null {
    if (selectedProjectId !== null && snapshot.projects.some((p) => p.id === selectedProjectId)) {
      return selectedProjectId;
    }
    return snapshot.projects[0]?.id ?? null;
  }

  async function stopRunning(): Promise<boolean> {
    if (snapshot.running === null) return true;
    try {
      await api.stop(snapshot.running.entryId, now());
      update({ running: null, error: null });
      return true;
    } catch {
      update({ error: messages.stopFailed });
      return false;
    }
  }

  async function startTimer(projectId: string | null): Promise<void> {
    if (snapshot.running !== null) {
      if (!(await stopRunning())) return;
      await syncMenu();
    }
    try {
      const running = await api.start(projectId, now());
      selectedProjectId = running.projectId;
      update({ running, error: null });
    } catch {
      update({ error: messages.startFailed });
    }
    await syncMenu();
    await syncTitle();
  }

  async function refresh(): Promise<void> {
    try {
      const [projects, running] = await Promise.all([api.listProjects(), api.runningTimer()]);
      if (running?.projectId != null) selectedProjectId = running.projectId;
      update({ projects, running, error: null });
    } catch {
      update({ error: messages.loadFailed });
    }
    await syncMenu();
    await syncTitle();
  }

  async function handleAction(action: TrayAction): Promise<void> {
    if (action.kind === "toggle") {
      if (snapshot.running === null) await startTimer(toggleProject());
      else {
        if (await stopRunning()) {
          await syncMenu();
          await syncTitle();
        }
      }
      return;
    }
    if (snapshot.running?.projectId === action.projectId) return;
    await startTimer(action.projectId);
  }

  async function tick(): Promise<void> {
    if (busy) return;
    const action = await bridge.nextAction();
    if (action !== null) {
      busy = true;
      try {
        await handleAction(action);
      } finally {
        busy = false;
      }
      return;
    }
    ticksSinceRefresh += 1;
    if (ticksSinceRefresh >= ticksPerRefresh) {
      ticksSinceRefresh = 0;
      busy = true;
      try {
        await refresh();
      } finally {
        busy = false;
      }
      return;
    }
    await syncTitle();
  }

  return {
    refresh,
    handleAction,
    start() {
      if (timer !== null) return;
      void refresh();
      timer = setInterval(() => {
        void tick();
      }, intervalMs);
    },
    stop() {
      if (timer !== null) clearInterval(timer);
      timer = null;
      void bridge.reset();
    },
    getState() {
      return snapshot;
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
