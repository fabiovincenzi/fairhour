import type { Logger } from "pino";

/** Result of one dependency check. */
export type CheckStatus = "up" | "down";

/** Overall health: any failed check makes the report unhealthy. */
export type HealthStatus = "ok" | "error";

/** A dependency the health endpoint probes. */
export interface HealthCheck {
  readonly name: string;
  /** Resolve when healthy; throw when unhealthy. */
  check(): Promise<void> | void;
}

export interface HealthCheckResult {
  readonly name: string;
  readonly status: CheckStatus;
  /** Cheap, monotonic duration in milliseconds (injected clock in tests). */
  readonly durationMs: number;
  /** A safe label for the failure; never the raw message, which can contain connection details. */
  readonly error?: string;
}

export interface HealthReport {
  readonly status: HealthStatus;
  readonly checks: readonly HealthCheckResult[];
}

export interface HealthCheckOptions {
  /** Injected for tests; defaults to `performance.now`. */
  readonly now?: () => number;
  /** How long one check may take before it counts as down. */
  readonly timeoutMs?: number;
}

function defaultNow(): number {
  return performance.now();
}

function elapsedMs(now: () => number, startedAt: number): number {
  return Math.max(0, Math.round(now() - startedAt));
}

const GENERIC_CHECK_FAILURE = "Health check failed";

function errorLabel(error: unknown): string {
  if (error instanceof Error && error.name !== "" && error.message !== GENERIC_CHECK_FAILURE) {
    return error.name;
  }
  return "check failed";
}

function withTimeout<T>(operation: Promise<T>, timeoutMs: number): Promise<T> {
  if (timeoutMs <= 0) return operation;

  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`Health check timed out after ${timeoutMs} ms`));
    }, timeoutMs);

    operation.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error instanceof Error ? error : new Error(GENERIC_CHECK_FAILURE, { cause: error }));
      },
    );
  });
}

/**
 * Run every check concurrently and build the report. A slow or throwing dependency marks the whole
 * report unhealthy instead of hanging the probe or failing the request.
 */
export async function runHealthChecks(
  checks: readonly HealthCheck[],
  { now = defaultNow, timeoutMs = 5_000 }: HealthCheckOptions = {},
): Promise<HealthReport> {
  const results = await Promise.all(
    checks.map(async (check): Promise<HealthCheckResult> => {
      const startedAt = now();
      try {
        await withTimeout(Promise.resolve(check.check()), timeoutMs);
        return { name: check.name, status: "up", durationMs: elapsedMs(now, startedAt) };
      } catch (error) {
        return {
          name: check.name,
          status: "down",
          durationMs: elapsedMs(now, startedAt),
          error: errorLabel(error),
        };
      }
    }),
  );

  const status = results.every((result) => result.status === "up") ? "ok" : "error";
  return { status, checks: results };
}

/** The subset of a postgres.js client the health check needs. */
export interface DatabaseSql {
  unsafe(query: string): Promise<unknown>;
}

/**
 * A check for the application database. `select 1` proves the pool can reach PostgreSQL; it reads
 * no tenant data and needs no migration, so it also works during the first boot.
 */
export function databaseCheck(sql: DatabaseSql): HealthCheck {
  return {
    name: "database",
    check: async () => {
      await sql.unsafe("select 1");
    },
  };
}

/**
 * Turn a report into the response of `GET /api/health`: `200` when healthy, `503` otherwise, never
 * cached (a load balancer must see the current state on every call).
 */
export function healthResponse(report: HealthReport): Response {
  return new Response(JSON.stringify(report), {
    status: report.status === "ok" ? 200 : 503,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
    },
  });
}

export type HealthHandler = () => Promise<Response>;

/** Build the route handler for `GET /api/health` around the given checks. */
export function createHealthHandler(
  checks: readonly HealthCheck[],
  options: HealthCheckOptions = {},
): HealthHandler {
  return async () => healthResponse(await runHealthChecks(checks, options));
}

/** A task that must finish before the process exits (close a pool, flush telemetry, ...). */
export interface ShutdownTask {
  readonly name: string;
  run(): Promise<void> | void;
}

export interface ShutdownOptions {
  /** How long one task may take. */
  readonly timeoutMs?: number;
  /** Structured logger; the API logger redacts the fields. */
  readonly logger?: Pick<Logger, "info" | "error">;
  /** Injected for tests; defaults to `process.exit`. */
  readonly exit?: (code: number) => void;
  /** Injected for tests; defaults to `performance.now`. */
  readonly now?: () => number;
}

export type ShutdownHandler = (reason?: string) => Promise<void>;

/**
 * Create the graceful-shutdown function. It runs once even when several signals arrive, runs the
 * tasks in order so a later task can depend on an earlier one (for example flush after closing
 * the database), and exits with `0` only when every task succeeded.
 */
export function createShutdownHandler(
  tasks: readonly ShutdownTask[],
  {
    timeoutMs = 10_000,
    logger,
    exit = (code: number) => process.exit(code),
    now = defaultNow,
  }: ShutdownOptions = {},
): ShutdownHandler {
  let pending: Promise<void> | undefined;

  return (reason = "shutdown") => {
    pending ??= (async () => {
      const startedAt = now();
      logger?.info({ reason }, "shutting down");

      const failed: string[] = [];
      for (const task of tasks) {
        const taskStartedAt = now();
        try {
          await withTimeout(Promise.resolve(task.run()), timeoutMs);
          logger?.info(
            { task: task.name, durationMs: elapsedMs(now, taskStartedAt) },
            "shutdown task finished",
          );
        } catch (error) {
          failed.push(task.name);
          logger?.error({ task: task.name, error: errorLabel(error) }, "shutdown task failed");
        }
      }

      logger?.info(
        { durationMs: elapsedMs(now, startedAt), failed: failed.length },
        failed.length === 0 ? "shutdown complete" : "shutdown finished with errors",
      );
      exit(failed.length === 0 ? 0 : 1);
    })();

    return pending;
  };
}

/** The subset of the process object that signal registration needs. */
export interface SignalTarget {
  on(event: NodeJS.Signals, listener: (signal: NodeJS.Signals) => void): unknown;
  off(event: NodeJS.Signals, listener: (signal: NodeJS.Signals) => void): unknown;
}

export interface RegisterShutdownOptions extends ShutdownOptions {
  /** Signals that trigger the shutdown. SIGTERM is what container runtimes send. */
  readonly signals?: readonly NodeJS.Signals[];
  /** Injected for tests; defaults to the global process. */
  readonly process?: SignalTarget;
}

/**
 * Register the shutdown handler for SIGTERM and SIGINT. Returns a function that removes the
 * listeners, which keeps tests and reloads from leaking handlers.
 */
export function registerGracefulShutdown(
  tasks: readonly ShutdownTask[],
  {
    signals = ["SIGTERM", "SIGINT"],
    process: target = process,
    ...options
  }: RegisterShutdownOptions = {},
): () => void {
  const shutdown = createShutdownHandler(tasks, options);
  const listener = (signal: NodeJS.Signals): void => {
    void shutdown(signal);
  };

  for (const signal of signals) target.on(signal, listener);
  return () => {
    for (const signal of signals) target.off(signal, listener);
  };
}
