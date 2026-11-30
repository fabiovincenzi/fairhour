import { randomUUID } from "node:crypto";
import {
  isSpanContextValid,
  SpanStatusCode,
  trace,
  type Attributes,
  type Exception,
  type Span,
  type Tracer,
} from "@opentelemetry/api";
import { z } from "zod";
import { redactSensitive } from "./logger";

/**
 * Telemetry configuration. Both transports stay off while their variable is empty, so a
 * self-hosted instance sends nothing anywhere until its operator opts in (ADR-0001).
 */
export const telemetryEnvSchema = z.object({
  SENTRY_DSN: z.preprocess(
    (value) => (value === "" ? undefined : value),
    z.url({ protocol: /^https?$/ }).optional(),
  ),
  OTEL_EXPORTER_OTLP_ENDPOINT: z.preprocess(
    (value) => (value === "" ? undefined : value),
    z.url({ protocol: /^https?$/ }).optional(),
  ),
  OTEL_SERVICE_NAME: z.string().trim().min(1).default("fairhour-web"),
});

export type TelemetryEnv = z.infer<typeof telemetryEnvSchema>;

/** Validate the telemetry environment without reading globals, so tests can pass a plain object. */
export function parseTelemetryEnv(
  source: Record<string, string | undefined> = process.env,
): TelemetryEnv {
  return telemetryEnvSchema.parse(source);
}

/** The parts of a Sentry DSN the Store API needs, with the secret kept separate from the URL. */
export interface SentryDsn {
  /** `https://host/<path prefix>/api/<project>/store/` */
  readonly endpoint: string;
  readonly publicKey: string;
  readonly secret?: string;
  readonly projectId: string;
}

/**
 * Parse a Sentry-compatible DSN (`https://<public key>[:<secret>]@<host>/<project id>`).
 *
 * The thrown message deliberately repeats neither the DSN nor its key, so a bad configuration
 * cannot leak a secret into a startup log.
 */
export function parseSentryDsn(dsn: string): SentryDsn {
  const url = new URL(dsn);
  const segments = url.pathname.split("/").filter(Boolean);
  const projectId = segments.at(-1);
  if (url.username === "" || projectId === undefined) {
    throw new Error("Invalid Sentry DSN: expected https://<public key>@<host>/<project id>");
  }

  const prefix = segments.slice(0, -1).join("/");
  const basePath = prefix === "" ? "" : `/${prefix}`;
  const endpoint = `${url.protocol}//${url.host}${basePath}/api/${projectId}/store/`;
  const publicKey = decodeURIComponent(url.username);
  const secret = url.password === "" ? undefined : decodeURIComponent(url.password);

  return secret === undefined
    ? { endpoint, publicKey, projectId }
    : { endpoint, publicKey, secret, projectId };
}

/** Context an error report may carry. Values under sensitive keys are redacted before sending. */
export interface ErrorContext {
  readonly tags?: Readonly<Record<string, string>>;
  readonly extra?: Readonly<Record<string, unknown>>;
  readonly request?: {
    readonly method?: string;
    readonly url?: string;
  };
}

/** Sentry-compatible error reporting. The no-op implementation is used without a DSN. */
export interface ErrorReporter {
  readonly enabled: boolean;
  /** Report one exception. Never rejects: a reporting failure must not break the request. */
  captureException(error: unknown, context?: ErrorContext): Promise<void>;
  /** Wait for reports that are still in flight. */
  flush(): Promise<void>;
}

export interface CreateErrorReporterOptions {
  /** Sentry-compatible DSN. Omit or leave empty to disable reporting. */
  readonly dsn?: string | undefined;
  readonly serviceName?: string;
  /** Injected for tests; defaults to the global `fetch`. */
  readonly fetch?: typeof fetch;
  /** Injected for tests; defaults to the current time. */
  readonly now?: () => Date;
  /** Injected for tests; defaults to a random UUID. */
  readonly generateEventId?: () => string;
  /** Called when a report could not be delivered, typically with the logger. */
  readonly onError?: (error: unknown) => void;
}

interface ErrorDescription {
  readonly type: string;
  readonly value: string;
}

function describeError(error: unknown): ErrorDescription {
  if (error instanceof Error) {
    return { type: error.name === "" ? "Error" : error.name, value: error.message };
  }
  if (typeof error === "string") return { type: "Error", value: error };
  return { type: "Error", value: "Non-error thrown" };
}

/** Keep only the origin and path of a request URL: query strings and fragments can carry PII. */
function sanitizeUrl(value: string): string | undefined {
  try {
    const url = new URL(value);
    return `${url.origin}${url.pathname}`;
  } catch {
    return undefined;
  }
}

function createNoopReporter(): ErrorReporter {
  return {
    enabled: false,
    captureException: () => Promise.resolve(),
    flush: () => Promise.resolve(),
  };
}

/**
 * Create the Sentry-compatible reporter. Without a DSN every method is a no-op, so callers can
 * report errors unconditionally. A configured reporter POSTs the Store API event without waiting
 * for it, and `flush` gives a graceful shutdown a chance to finish the request.
 */
export function createErrorReporter({
  dsn,
  serviceName = "fairhour-web",
  fetch: fetchImpl = globalThis.fetch,
  now = () => new Date(),
  generateEventId = () => randomUUID(),
  onError,
}: CreateErrorReporterOptions = {}): ErrorReporter {
  if (dsn === undefined || dsn === "") return createNoopReporter();

  const parsed = parseSentryDsn(dsn);
  const pending = new Set<Promise<void>>();

  async function send(error: unknown, context?: ErrorContext): Promise<void> {
    const requestUrl = context?.request?.url;
    const sanitizedUrl = requestUrl === undefined ? undefined : sanitizeUrl(requestUrl);
    const method = context?.request?.method;
    const request =
      method === undefined && sanitizedUrl === undefined
        ? undefined
        : {
            ...(method === undefined ? {} : { method }),
            ...(sanitizedUrl === undefined ? {} : { url: sanitizedUrl }),
          };

    const event = {
      event_id: generateEventId(),
      timestamp: now().toISOString(),
      platform: "node",
      level: "error",
      logger: serviceName,
      exception: { values: [describeError(error)] },
      ...(context?.tags === undefined ? {} : { tags: redactSensitive(context.tags) }),
      ...(context?.extra === undefined ? {} : { extra: redactSensitive(context.extra) }),
      ...(request === undefined ? {} : { request }),
    };

    const auth = [
      "Sentry sentry_version=7",
      `sentry_client=fairhour`,
      `sentry_key=${parsed.publicKey}`,
      ...(parsed.secret === undefined ? [] : [`sentry_secret=${parsed.secret}`]),
    ].join(", ");

    await fetchImpl(parsed.endpoint, {
      method: "POST",
      headers: { "content-type": "application/json", "x-sentry-auth": auth },
      body: JSON.stringify(event),
    });
  }

  return {
    enabled: true,
    captureException: async (error, context) => {
      // Reporting is best effort: a DNS failure or a 5xx from the collector changes neither the
      // response nor the logs of the request it reports.
      const report = send(error, context).catch((reportError: unknown) => {
        onError?.(reportError);
      });
      pending.add(report);
      try {
        await report;
      } finally {
        pending.delete(report);
      }
    },
    flush: async () => {
      await Promise.allSettled([...pending]);
    },
  };
}

/** The default OpenTelemetry tracer name; the SDK registered by the app decides what it does. */
export const DEFAULT_TRACER_NAME = "fairhour";

/** Get a tracer from the globally registered provider (a no-op provider until one is set). */
export function getTracer(name: string = DEFAULT_TRACER_NAME, version?: string): Tracer {
  return version === undefined ? trace.getTracer(name) : trace.getTracer(name, version);
}

/**
 * Run `fn` inside an active span, following the OpenTelemetry API. Failures are recorded on the
 * span and rethrown; the span always ends. With no SDK registered this is a cheap no-op.
 */
export async function withSpan<T>(
  tracer: Tracer,
  name: string,
  fn: (span: Span) => T | Promise<T>,
  attributes?: Attributes,
): Promise<T> {
  const options = attributes === undefined ? {} : { attributes };
  return tracer.startActiveSpan(name, options, async (span) => {
    try {
      return await fn(span);
    } catch (error) {
      const exception: Exception = describeException(error);
      span.recordException(exception);
      span.setStatus({ code: SpanStatusCode.ERROR });
      throw error;
    } finally {
      span.end();
    }
  });
}

function describeException(error: unknown): Exception {
  if (error instanceof Error) return error;
  if (typeof error === "string") return error;
  return describeError(error).value;
}

/** The identifiers of one span, ready to be added to a log line as `traceId` and `spanId`. */
export interface LogTraceContext {
  readonly traceId: string;
  readonly spanId: string;
}

/** Extract the log fields from a span, or `undefined` when its context is not valid. */
export function traceContext(span: Span): LogTraceContext | undefined {
  const spanContext = span.spanContext();
  if (!isSpanContextValid(spanContext)) return undefined;

  return { traceId: spanContext.traceId, spanId: spanContext.spanId };
}

/** The active trace context, or `undefined` when there is no valid active span. */
export function currentTraceContext(): LogTraceContext | undefined {
  const span = trace.getActiveSpan();
  return span === undefined ? undefined : traceContext(span);
}
