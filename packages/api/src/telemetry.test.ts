import { SpanStatusCode, trace, TraceFlags } from "@opentelemetry/api";
import type { Span, SpanContext, SpanStatus, Tracer } from "@opentelemetry/api";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createErrorReporter,
  currentTraceContext,
  getTracer,
  parseSentryDsn,
  parseTelemetryEnv,
  traceContext,
  withSpan,
} from "./telemetry";

class TestSpan implements Span {
  readonly ended = vi.fn();
  readonly status = vi.fn();
  readonly exception = vi.fn();

  spanContext(): SpanContext {
    return { traceId: "a".repeat(32), spanId: "b".repeat(16), traceFlags: TraceFlags.SAMPLED };
  }

  setAttribute(): this {
    return this;
  }

  setAttributes(): this {
    return this;
  }

  addEvent(): this {
    return this;
  }

  addLink(): this {
    return this;
  }

  addLinks(): this {
    return this;
  }

  setStatus(status: SpanStatus): this {
    this.status(status);
    return this;
  }

  updateName(): this {
    return this;
  }

  end(): void {
    this.ended();
  }

  isRecording(): boolean {
    return true;
  }

  recordException(...args: Parameters<Span["recordException"]>): void {
    this.exception(...args);
  }
}

class TestTracer implements Tracer {
  constructor(private readonly span: Span) {}

  startSpan(): Span {
    return this.span;
  }

  startActiveSpan<F extends (span: Span) => unknown>(
    _name: string,
    optionsOrFn: unknown,
    maybeFn?: F,
  ): ReturnType<F> {
    const fn = maybeFn ?? optionsOrFn;
    if (typeof fn !== "function") throw new Error("missing span callback");
    return (fn as (span: Span) => unknown)(this.span) as ReturnType<F>;
  }
}

function createTestSpan(): TestSpan {
  return new TestSpan();
}

function createTestTracer(span: Span): Tracer {
  return new TestTracer(span);
}

function parseBody(init: RequestInit | undefined): Record<string, unknown> {
  const body = init?.body;
  if (typeof body !== "string") throw new Error("expected a JSON string body");
  return JSON.parse(body) as Record<string, unknown>;
}

describe("parseTelemetryEnv", () => {
  it("turns empty endpoints off and applies the service name default", () => {
    expect(parseTelemetryEnv({ SENTRY_DSN: "", OTEL_EXPORTER_OTLP_ENDPOINT: "" })).toEqual({
      OTEL_SERVICE_NAME: "fairhour-web",
    });
  });

  it("accepts configured endpoints and a service name", () => {
    expect(
      parseTelemetryEnv({
        SENTRY_DSN: "https://key@example.com/42",
        OTEL_EXPORTER_OTLP_ENDPOINT: "http://localhost:4318",
        OTEL_SERVICE_NAME: "fairhour-api",
      }),
    ).toEqual({
      SENTRY_DSN: "https://key@example.com/42",
      OTEL_EXPORTER_OTLP_ENDPOINT: "http://localhost:4318",
      OTEL_SERVICE_NAME: "fairhour-api",
    });
  });

  it("rejects malformed endpoints", () => {
    expect(() => parseTelemetryEnv({ SENTRY_DSN: "not a url" })).toThrow();
    expect(() => parseTelemetryEnv({ OTEL_EXPORTER_OTLP_ENDPOINT: "ftp://otel" })).toThrow();
    expect(() => parseTelemetryEnv({ OTEL_SERVICE_NAME: "  " })).toThrow();
  });
});

describe("parseSentryDsn", () => {
  it("builds the Store API endpoint and keeps the key out of the URL", () => {
    expect(parseSentryDsn("https://public-key@example.com/42")).toEqual({
      endpoint: "https://example.com/api/42/store/",
      publicKey: "public-key",
      projectId: "42",
    });
  });

  it("supports a path prefix, a trailing slash and an optional secret", () => {
    expect(parseSentryDsn("https://key:secret@example.com/sentry/42/")).toEqual({
      endpoint: "https://example.com/sentry/api/42/store/",
      publicKey: "key",
      secret: "secret",
      projectId: "42",
    });
  });

  it("rejects a DSN without a public key or project id without repeating it", () => {
    expect(() => parseSentryDsn("https://example.com/42")).toThrow(/public key/);
    expect(() => parseSentryDsn("https://key@example.com")).toThrow(/project id/);
    expect(() => parseSentryDsn("https://key@example.com")).not.toThrow(/key@example/);
  });
});

describe("createErrorReporter", () => {
  it("is disabled and never calls fetch without a DSN", async () => {
    const fetchMock = vi.fn<typeof fetch>(() => Promise.resolve(new Response()));
    const reporter = createErrorReporter({ dsn: "", fetch: fetchMock });

    expect(reporter.enabled).toBe(false);
    await reporter.captureException(new Error("boom"));
    await reporter.flush();

    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("posts a redacted Store API event", async () => {
    const fetchMock = vi.fn<typeof fetch>(() => Promise.resolve(new Response()));
    const reporter = createErrorReporter({
      dsn: "https://public-key@example.com/42",
      serviceName: "fairhour-api",
      fetch: fetchMock,
      now: () => new Date("2026-01-02T03:04:05.000Z"),
      generateEventId: () => "event-1",
    });

    await reporter.captureException(new Error("boom"), {
      tags: { email: "ada@example.com", component: "api" },
      extra: { password: "hunter2", requestId: "req-1" },
      request: { method: "POST", url: "https://app.example.com/api?email=ada#fragment" },
    });

    expect(reporter.enabled).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const call = fetchMock.mock.calls.at(0);
    if (call === undefined) throw new Error("expected a report");
    const [url, init] = call;
    expect(url).toBe("https://example.com/api/42/store/");
    expect(init?.method).toBe("POST");
    const headers = new Headers(init?.headers);
    expect(headers.get("x-sentry-auth")).toContain("sentry_key=public-key");
    expect(headers.get("x-sentry-auth")).not.toContain("sentry_secret");

    const event = parseBody(init);
    expect(event).toMatchObject({
      event_id: "event-1",
      timestamp: "2026-01-02T03:04:05.000Z",
      platform: "node",
      level: "error",
      logger: "fairhour-api",
      exception: { values: [{ type: "Error", value: "boom" }] },
      tags: { email: "[redacted]", component: "api" },
      extra: { password: "[redacted]", requestId: "req-1" },
      request: { method: "POST", url: "https://app.example.com/api" },
    });
  });

  it("sends the optional secret and describes non-error values safely", async () => {
    const fetchMock = vi.fn<typeof fetch>(() => Promise.resolve(new Response()));
    const reporter = createErrorReporter({
      dsn: "https://key:secret@example.com/42",
      fetch: fetchMock,
      generateEventId: () => "event-2",
    });

    await reporter.captureException({ detail: "personal data" });

    const call = fetchMock.mock.calls.at(0);
    if (call === undefined) throw new Error("expected a report");
    const [, init] = call;
    expect(new Headers(init?.headers).get("x-sentry-auth")).toContain("sentry_secret=secret");
    const event = parseBody(init) as {
      exception: { values: { type: string; value: string }[] };
    };
    expect(event.exception.values[0]).toEqual({ type: "Error", value: "Non-error thrown" });
  });

  it("keeps a string exception and an invalid request URL safe", async () => {
    const fetchMock = vi.fn<typeof fetch>(() => Promise.resolve(new Response()));
    const reporter = createErrorReporter({ dsn: "https://key@example.com/42", fetch: fetchMock });

    await reporter.captureException("rejected", { request: { url: "not a url" } });

    const call = fetchMock.mock.calls.at(0);
    if (call === undefined) throw new Error("expected a report");
    const event = parseBody(call[1]);
    expect(event.exception).toEqual({ values: [{ type: "Error", value: "rejected" }] });
    expect(event.request).toBeUndefined();
  });

  it("never rejects when the collector is unavailable", async () => {
    const failure = new Error("network down");
    const onError = vi.fn();
    const reporter = createErrorReporter({
      dsn: "https://key@example.com/42",
      fetch: () => Promise.reject(failure),
      onError,
    });

    await expect(reporter.captureException(new Error("boom"))).resolves.toBeUndefined();
    expect(onError).toHaveBeenCalledWith(failure);
  });

  it("flushes reports that are still in flight", async () => {
    let resolveFetch: (response: Response) => void = () => undefined;
    const fetchMock = vi.fn<typeof fetch>(
      () =>
        new Promise<Response>((resolve) => {
          resolveFetch = resolve;
        }),
    );
    const reporter = createErrorReporter({ dsn: "https://key@example.com/42", fetch: fetchMock });

    const capture = reporter.captureException(new Error("boom"));
    const flush = reporter.flush();
    expect(fetchMock).toHaveBeenCalledTimes(1);

    resolveFetch(new Response());
    await Promise.all([capture, flush]);
  });
});

describe("withSpan", () => {
  it("runs the callback in a span, passes attributes and ends it", async () => {
    const span = createTestSpan();
    const tracer = createTestTracer(span);

    await expect(
      withSpan(tracer, "work", () => Promise.resolve("done"), { component: "api" }),
    ).resolves.toBe("done");

    expect(span.ended).toHaveBeenCalledTimes(1);
    expect(span.status).not.toHaveBeenCalled();
  });

  it("records failures and rethrows them", async () => {
    const span = createTestSpan();
    const tracer = createTestTracer(span);
    const failure = new Error("boom");

    await expect(withSpan(tracer, "work", () => Promise.reject(failure))).rejects.toBe(failure);

    expect(span.exception).toHaveBeenCalledWith(failure);
    expect(span.status).toHaveBeenCalledWith({ code: SpanStatusCode.ERROR });
    expect(span.ended).toHaveBeenCalledTimes(1);
  });

  it("records a thrown string", async () => {
    const span = createTestSpan();
    const tracer = createTestTracer(span);

    const notAnError = "plain failure" as unknown as Error;

    await expect(withSpan(tracer, "work", () => Promise.reject(notAnError))).rejects.toBe(
      "plain failure",
    );

    expect(span.exception).toHaveBeenCalledWith("plain failure");
  });

  it("records a non-error object as a safe description", async () => {
    const span = createTestSpan();
    const tracer = createTestTracer(span);

    const notAnError = { secret: "value" } as unknown as Error;

    await expect(withSpan(tracer, "work", () => Promise.reject(notAnError))).rejects.toEqual({
      secret: "value",
    });

    expect(span.exception).toHaveBeenCalledWith("Non-error thrown");
  });
});

describe("trace context", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("extracts valid identifiers from a span", () => {
    const span = trace.wrapSpanContext({
      traceId: "a".repeat(32),
      spanId: "b".repeat(16),
      traceFlags: TraceFlags.SAMPLED,
    });

    expect(traceContext(span)).toEqual({ traceId: "a".repeat(32), spanId: "b".repeat(16) });
  });

  it("returns undefined for an invalid span context", () => {
    const span = trace.wrapSpanContext({
      traceId: "0".repeat(32),
      spanId: "0".repeat(16),
      traceFlags: TraceFlags.NONE,
    });

    expect(traceContext(span)).toBeUndefined();
  });

  it("returns the active span fields and a default tracer", () => {
    const span = trace.wrapSpanContext({
      traceId: "c".repeat(32),
      spanId: "d".repeat(16),
      traceFlags: TraceFlags.SAMPLED,
    });
    vi.spyOn(trace, "getActiveSpan").mockReturnValue(span);

    expect(currentTraceContext()).toEqual({ traceId: "c".repeat(32), spanId: "d".repeat(16) });
    expect(getTracer().startSpan("test")).toBeDefined();
    expect(getTracer("custom", "1.0.0").startSpan("test")).toBeDefined();
  });

  it("returns undefined when nothing is active", () => {
    vi.spyOn(trace, "getActiveSpan").mockReturnValue(undefined);

    expect(currentTraceContext()).toBeUndefined();
  });
});
