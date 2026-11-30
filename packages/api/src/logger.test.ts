import { describe, expect, it } from "vitest";
import { createLogger, isSensitiveKey, redactSensitive, REDACTED } from "./logger";

function capture() {
  const lines: string[] = [];
  const destination = {
    write(chunk: string) {
      lines.push(chunk);
    },
  };
  return { lines, destination };
}

describe("redactSensitive", () => {
  it("redacts sensitive keys at any depth and copies instead of mutating", () => {
    const input = {
      requestId: "req-1",
      user: {
        email: "ada@example.com",
        name: "Ada Lovelace",
        profile: { phone: "+39 333 1234567" },
      },
      headers: {
        authorization: "Bearer secret",
        cookie: "session=abc",
        "x-api-key": "key-123",
      },
      password: "hunter2",
      nested: [{ accessToken: "token-value" }],
    };

    const output = redactSensitive(input);

    expect(output).not.toBe(input);
    expect(input.user.email).toBe("ada@example.com");
    expect(output).toMatchObject({
      requestId: "req-1",
      user: {
        email: REDACTED,
        name: REDACTED,
        profile: { phone: REDACTED },
      },
      headers: {
        authorization: REDACTED,
        cookie: REDACTED,
        "x-api-key": REDACTED,
      },
      password: REDACTED,
      nested: [{ accessToken: REDACTED }],
    });
  });

  it("leaves non-sensitive values and non-plain objects untouched", () => {
    const at = new Date("2026-01-01T00:00:00.000Z");
    const output = redactSensitive({ at, count: 3, active: true, nothing: null });

    expect(output.at).toBe(at);
    expect(output).toMatchObject({ count: 3, active: true, nothing: null });
  });

  it("marks circular references instead of recursing forever", () => {
    interface Node {
      email: string;
      self?: Node;
    }
    const input: Node = { email: "ada@example.com" };
    input.self = input;

    const output = redactSensitive(input);

    expect(output.email).toBe(REDACTED);
    expect(output.self).toBe("[circular]");
  });

  it("recognises composed secret and PII key names", () => {
    expect(isSensitiveKey("email")).toBe(true);
    expect(isSensitiveKey("userEmail")).toBe(true);
    expect(isSensitiveKey("x-api-key")).toBe(true);
    expect(isSensitiveKey("csrfToken")).toBe(true);
    expect(isSensitiveKey("passwordHash")).toBe(true);
    expect(isSensitiveKey("requestId")).toBe(false);
    expect(isSensitiveKey("emailVerified")).toBe(false);
    expect(isSensitiveKey("tokenCount")).toBe(false);
  });
});

describe("createLogger", () => {
  it("writes JSON lines with redacted secrets and PII", () => {
    const { lines, destination } = capture();
    const logger = createLogger({ destination, level: "info" });

    logger.info(
      {
        user: { email: "ada@example.com", name: "Ada" },
        password: "hunter2",
        accessToken: "token-value",
        requestId: "req-1",
      },
      "signed in",
    );

    expect(lines).toHaveLength(1);
    const record = JSON.parse(lines[0] ?? "{}") as Record<string, unknown>;
    expect(record).toMatchObject({
      service: "fairhour-api",
      msg: "signed in",
      requestId: "req-1",
      password: REDACTED,
      accessToken: REDACTED,
      user: { email: REDACTED, name: REDACTED },
    });
  });

  it("redacts child bindings", () => {
    const { lines, destination } = capture();
    const logger = createLogger({ destination, level: "info" });
    const child = logger.child({ email: "ada@example.com", workspaceId: "ws-1" });

    child.info("hello");

    const record = JSON.parse(lines[0] ?? "{}") as Record<string, unknown>;
    expect(record).toMatchObject({ email: REDACTED, workspaceId: "ws-1" });
  });

  it("redacts custom fields on a serialized error", () => {
    const { lines, destination } = capture();
    const logger = createLogger({ destination, level: "info" });
    const error = Object.assign(new Error("boom"), {
      email: "ada@example.com",
      requestId: "req-1",
    });

    logger.error({ err: error }, "request failed");

    const record = JSON.parse(lines[0] ?? "{}") as { err: Record<string, unknown> };
    expect(record.err).toMatchObject({
      type: "Error",
      message: "boom",
      email: REDACTED,
      requestId: "req-1",
    });
  });

  it("passes a non-error err value through", () => {
    const { lines, destination } = capture();
    const logger = createLogger({ destination, level: "info" });

    logger.error({ err: "oops" }, "request failed");

    const record = JSON.parse(lines[0] ?? "{}") as { err: unknown };
    expect(record.err).toBe("oops");
  });

  it("uses the requested level", () => {
    const { lines, destination } = capture();
    const logger = createLogger({ destination, level: "error" });

    logger.info("dropped");
    logger.error("kept");

    expect(lines).toHaveLength(1);
    expect(JSON.parse(lines[0] ?? "{}")).toMatchObject({ msg: "kept" });
  });
});
