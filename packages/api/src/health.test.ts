import type { Logger } from "pino";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createHealthHandler,
  createShutdownHandler,
  databaseCheck,
  healthResponse,
  registerGracefulShutdown,
  runHealthChecks,
  type HealthCheck,
  type ShutdownTask,
} from "./health";

function healthy(name = "database"): HealthCheck {
  return { name, check: () => Promise.resolve() };
}

function fakeLogger(): Pick<Logger, "info" | "error"> {
  return { info: vi.fn(), error: vi.fn() };
}

describe("runHealthChecks", () => {
  it("reports ok when every check is up", async () => {
    const report = await runHealthChecks([healthy(), healthy("cache")], { now: () => 0 });

    expect(report).toEqual({
      status: "ok",
      checks: [
        { name: "database", status: "up", durationMs: 0 },
        { name: "cache", status: "up", durationMs: 0 },
      ],
    });
  });

  it("reports error and a safe label when a check throws", async () => {
    const failure = new Error("connection string with a secret");
    failure.name = "DatabaseError";

    const report = await runHealthChecks(
      [healthy(), { name: "database", check: () => Promise.reject(failure) }],
      { now: () => 0 },
    );

    expect(report.status).toBe("error");
    expect(report.checks[1]).toEqual({
      name: "database",
      status: "down",
      durationMs: 0,
      error: "DatabaseError",
    });
  });

  it("labels a non-error rejection generically", async () => {
    const notAnError = { name: "not an Error" } as unknown as Error;
    const report = await runHealthChecks(
      [{ name: "database", check: () => Promise.reject(notAnError) }],
      { now: () => 0 },
    );

    expect(report.checks[0]).toMatchObject({ status: "down", error: "check failed" });
  });

  it("marks a check that exceeds the timeout as down", async () => {
    const report = await runHealthChecks(
      [{ name: "database", check: () => new Promise<void>(() => undefined) }],
      { timeoutMs: 1 },
    );

    expect(report.status).toBe("error");
    expect(report.checks[0]).toMatchObject({ status: "down", error: "Error" });
  });

  it("does not apply a timer for a zero timeout", async () => {
    const report = await runHealthChecks([healthy()], { timeoutMs: 0, now: () => 0 });

    expect(report.status).toBe("ok");
  });
});

describe("databaseCheck", () => {
  it("proves the connection with a read-only query", async () => {
    const unsafe = vi.fn(() => Promise.resolve([{ "?column?": 1 }]));
    const check = databaseCheck({ unsafe });

    await expect(Promise.resolve(check.check())).resolves.toBeUndefined();
    expect(unsafe).toHaveBeenCalledWith("select 1");
  });

  it("propagates a connection failure", async () => {
    const failure = new Error("offline");
    const check = databaseCheck({ unsafe: () => Promise.reject(failure) });

    await expect(Promise.resolve(check.check())).rejects.toBe(failure);
  });
});

describe("healthResponse", () => {
  it("returns 200 and a non-cacheable JSON body when healthy", async () => {
    const response = healthResponse({
      status: "ok",
      checks: [{ name: "database", status: "up", durationMs: 1 }],
    });

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("application/json; charset=utf-8");
    expect(response.headers.get("cache-control")).toBe("no-store");
    await expect(response.json()).resolves.toEqual({
      status: "ok",
      checks: [{ name: "database", status: "up", durationMs: 1 }],
    });
  });

  it("returns 503 when a check is down", () => {
    const response = healthResponse({
      status: "error",
      checks: [{ name: "database", status: "down", durationMs: 1, error: "Error" }],
    });

    expect(response.status).toBe(503);
  });
});

describe("createHealthHandler", () => {
  it("runs the checks and returns their response", async () => {
    const response = await createHealthHandler([healthy()])();

    expect(response.status).toBe(200);
  });
});

describe("createShutdownHandler", () => {
  it("runs tasks in order once, reports and exits successfully", async () => {
    const events: string[] = [];
    const logger = fakeLogger();
    const exit = vi.fn();
    const tasks: ShutdownTask[] = [
      { name: "http", run: () => void events.push("http") },
      {
        name: "database",
        run: () => {
          events.push("database");
        },
      },
    ];
    const shutdown = createShutdownHandler(tasks, { logger, exit, now: () => 0 });

    const first = shutdown("SIGTERM");
    const second = shutdown("SIGINT");
    expect(second).toBe(first);

    await first;

    expect(events).toEqual(["http", "database"]);
    expect(exit).toHaveBeenCalledWith(0);
    expect(logger.info).toHaveBeenCalledWith({ reason: "SIGTERM" }, "shutting down");
    expect(logger.info).toHaveBeenCalledWith({ durationMs: 0, failed: 0 }, "shutdown complete");
    expect(logger.error).not.toHaveBeenCalled();
  });

  it("continues after a failure and exits with code 1", async () => {
    const events: string[] = [];
    const logger = fakeLogger();
    const exit = vi.fn();
    const failure = new Error("close failed");
    failure.name = "CloseError";
    const shutdown = createShutdownHandler(
      [
        {
          name: "database",
          run: () => {
            events.push("database");
            return Promise.reject(failure);
          },
        },
        { name: "http", run: () => void events.push("http") },
      ],
      { logger, exit, now: () => 0 },
    );

    await shutdown();

    expect(events).toEqual(["database", "http"]);
    expect(exit).toHaveBeenCalledWith(1);
    expect(logger.error).toHaveBeenCalledWith(
      { task: "database", error: "CloseError" },
      "shutdown task failed",
    );
    expect(logger.info).toHaveBeenCalledWith(
      { durationMs: 0, failed: 1 },
      "shutdown finished with errors",
    );
  });

  it("times out a stuck task", async () => {
    const exit = vi.fn();
    const shutdown = createShutdownHandler(
      [{ name: "database", run: () => new Promise<void>(() => undefined) }],
      { exit, timeoutMs: 1, now: () => 0 },
    );

    await shutdown();

    expect(exit).toHaveBeenCalledWith(1);
  });
});

describe("registerGracefulShutdown", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("runs the shutdown for SIGTERM and removes its listeners again", async () => {
    const exit = vi.fn();
    const listeners = new Map<NodeJS.Signals, (signal: NodeJS.Signals) => void>();
    const target = {
      on: vi.fn((signal: NodeJS.Signals, listener: (signal: NodeJS.Signals) => void) => {
        listeners.set(signal, listener);
      }),
      off: vi.fn((signal: NodeJS.Signals) => {
        listeners.delete(signal);
      }),
    };

    const unregister = registerGracefulShutdown(
      [{ name: "database", run: () => Promise.resolve() }],
      { process: target, exit, timeoutMs: 10 },
    );

    expect([...listeners.keys()]).toEqual(["SIGTERM", "SIGINT"]);
    listeners.get("SIGTERM")?.("SIGTERM");

    await vi.waitFor(() => {
      expect(exit).toHaveBeenCalledWith(0);
    });

    unregister();
    expect(target.off).toHaveBeenCalledTimes(2);
    expect(listeners.size).toBe(0);
  });
});
