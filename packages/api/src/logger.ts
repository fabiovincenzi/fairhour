import { pino } from "pino";
import type { Bindings, ChildLoggerOptions, DestinationStream, Logger, LoggerOptions } from "pino";

/** Replace the value of every sensitive field with this string. */
export const REDACTED = "[redacted]";

/**
 * Lowercased, punctuation-free keys whose values are secrets or personal data. The logger never
 * writes them: a `Secret`, a session token, an email address or a person's name in a log line is a
 * leak waiting for the first incident response.
 */
const SENSITIVE_KEYS: ReadonlySet<string> = new Set([
  "address",
  "apikey",
  "authorization",
  "cardnumber",
  "clientsecret",
  "cookie",
  "creditcard",
  "cvc",
  "cvv",
  "dateofbirth",
  "email",
  "emailaddress",
  "firstname",
  "fiscalcode",
  "fullname",
  "iban",
  "idtoken",
  "ip",
  "ipaddress",
  "lastname",
  "name",
  "otp",
  "passphrase",
  "passwd",
  "password",
  "phone",
  "phonenumber",
  "privatekey",
  "proxyauthorization",
  "refreshtoken",
  "secret",
  "setcookie",
  "street",
  "surname",
  "taxid",
  "token",
  "vatnumber",
]);

/**
 * Suffixes that make a key sensitive even when it is composed (`userEmail`, `csrfToken`,
 * `x-api-key`, ...). Exact matching alone would miss the names applications actually use.
 */
const SENSITIVE_SUFFIXES: readonly string[] = [
  "apikey",
  "email",
  "ipaddress",
  "password",
  "passwordhash",
  "phone",
  "secret",
  "token",
];

function normalizeKey(key: string): string {
  return key.toLowerCase().replace(/[^a-z0-9]/g, "");
}

/** Whether a log field must be hidden, by exact name or by one of the sensitive suffixes. */
export function isSensitiveKey(key: string): boolean {
  const normalized = normalizeKey(key);
  return (
    SENSITIVE_KEYS.has(normalized) ||
    SENSITIVE_SUFFIXES.some((suffix) => normalized.endsWith(suffix))
  );
}

function isPlainObject(value: object): value is Record<string, unknown> {
  const prototype = Object.getPrototypeOf(value) as object | null;
  return prototype === Object.prototype || prototype === null;
}

/**
 * Deep-copy a log object, replacing sensitive values at any depth. Arrays are walked, plain
 * objects are rebuilt, and values that are not plain data (errors, dates, buffers, class
 * instances) are returned untouched so pino's serializers can still handle them.
 */
function redactValue(value: unknown, seen: WeakSet<object>): unknown {
  if (value === null || typeof value !== "object") return value;

  if (seen.has(value)) return "[circular]";
  seen.add(value);

  if (Array.isArray(value)) {
    return value.map((item) => redactValue(item, seen));
  }

  if (!isPlainObject(value)) return value;

  const copy: Record<string, unknown> = {};
  for (const [key, child] of Object.entries(value)) {
    copy[key] = isSensitiveKey(key) ? REDACTED : redactValue(child, seen);
  }
  return copy;
}

/** Return a copy of `value` with secrets and personal data replaced by {@link REDACTED}. */
export function redactSensitive<T>(value: T): T {
  return redactValue(value, new WeakSet()) as T;
}

/** Wrap a logger so child bindings are redacted before pino serialises them. */
function attachRedaction(logger: Logger): Logger {
  // Pino resets the bindings formatter for a child created without options, so child bindings
  // must be redacted here instead of relying on `formatters.bindings` alone.
  const originalChild = logger.child.bind(logger) as unknown as (
    bindings: Bindings,
    options?: ChildLoggerOptions,
  ) => Logger;
  const child = (bindings: Bindings, options?: ChildLoggerOptions): Logger =>
    attachRedaction(originalChild(redactSensitive(bindings), options));
  logger.child = child as unknown as Logger["child"];
  return logger;
}

export interface CreateLoggerOptions {
  /** Pino level name: trace, debug, info, warn, error, fatal or silent. */
  readonly level?: string;
  /** Where to write the JSON lines. Defaults to stdout. */
  readonly destination?: DestinationStream;
  /** Base bindings on every line. Contains no personal data by default. */
  readonly base?: Readonly<Record<string, unknown>>;
}

/**
 * Create the application logger. Every line is JSON, UTC-timestamped, and redacted at any depth
 * before pino serializes it, both for the object passed to the log method and for child bindings.
 */
export function createLogger({
  level = "info",
  destination,
  base = { service: "fairhour-api" },
}: CreateLoggerOptions = {}): Logger {
  const options: LoggerOptions = {
    level,
    base,
    timestamp: pino.stdTimeFunctions.isoTime,
    formatters: {
      log: (object) => redactSensitive(object),
      bindings: (bindings) => redactSensitive(bindings),
    },
    // Pino's error serializer keeps custom fields on the error; redact them like any other object.
    serializers: {
      // The standard serializer returns an object with its own prototype, which the deep redactor
      // leaves alone; spreading it back to a plain object lets the sensitive-key check run. A
      // non-error `err` value (a string, say) is passed through unchanged.
      err: (error: unknown) => {
        const serialized: unknown = pino.stdSerializers.err(error as Error);
        if (serialized === null || typeof serialized !== "object") return serialized;
        return redactSensitive({ ...serialized });
      },
    },
  };

  const logger = destination === undefined ? pino(options) : pino(options, destination);
  return attachRedaction(logger);
}
