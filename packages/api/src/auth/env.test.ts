import { describe, expect, it } from "vitest";
import { parseAuthEnv } from "./env";

const secret = "a".repeat(32);

function dev(overrides: Record<string, string | undefined> = {}) {
  return { NODE_ENV: "test", BETTER_AUTH_SECRET: secret, ...overrides };
}

describe("parseAuthEnv", () => {
  it("applies SMTP defaults and leaves OAuth providers off", () => {
    const env = parseAuthEnv(dev());
    expect(env.SMTP_HOST).toBe("localhost");
    expect(env.SMTP_PORT).toBe(1025);
    expect(env.SMTP_USER).toBe("");
    expect(env.SMTP_PASSWORD).toBe("");
    expect(env.SMTP_FROM).toBe("Fairhour <no-reply@fairhour.localhost>");
    expect(env.GOOGLE_CLIENT_ID).toBeUndefined();
    expect(env.GITHUB_CLIENT_ID).toBeUndefined();
  });

  it("coerces the SMTP port and accepts whitespace in the from address", () => {
    const env = parseAuthEnv(dev({ SMTP_PORT: "2525", SMTP_FROM: "Fairhour <dev@example.com>" }));
    expect(env.SMTP_PORT).toBe(2525);
    expect(env.SMTP_FROM).toBe("Fairhour <dev@example.com>");
  });

  it("treats empty OAuth values as unset", () => {
    const env = parseAuthEnv(dev({ GOOGLE_CLIENT_ID: "", GITHUB_CLIENT_SECRET: "" }));
    expect(env.GOOGLE_CLIENT_ID).toBeUndefined();
    expect(env.GITHUB_CLIENT_SECRET).toBeUndefined();
  });

  it("rejects the placeholder secret from .env.example", () => {
    expect(() =>
      parseAuthEnv(dev({ BETTER_AUTH_SECRET: "replace-me-with-the-output-of-openssl-rand" })),
    ).toThrow(/placeholder/);
  });

  it("requires a secret", () => {
    expect(() => parseAuthEnv({ NODE_ENV: "test" })).toThrow(/BETTER_AUTH_SECRET/);
    expect(() => parseAuthEnv(dev({ BETTER_AUTH_SECRET: "" }))).toThrow(/BETTER_AUTH_SECRET/);
  });

  it("allows a short secret outside production", () => {
    expect(parseAuthEnv(dev({ BETTER_AUTH_SECRET: "short" })).BETTER_AUTH_SECRET).toBe("short");
  });

  it("rejects a secret shorter than 32 characters in production", () => {
    expect(() =>
      parseAuthEnv({ NODE_ENV: "production", BETTER_AUTH_SECRET: "a".repeat(31) }),
    ).toThrow(/32 characters/);
    expect(() =>
      parseAuthEnv({ NODE_ENV: "production", BETTER_AUTH_SECRET: "a".repeat(32) }),
    ).not.toThrow();
  });

  it("accepts a complete OAuth pair and rejects half of one", () => {
    const env = parseAuthEnv(
      dev({
        GOOGLE_CLIENT_ID: "google-id",
        GOOGLE_CLIENT_SECRET: "google-secret",
        GITHUB_CLIENT_ID: "github-id",
        GITHUB_CLIENT_SECRET: "github-secret",
      }),
    );
    expect(env.GOOGLE_CLIENT_ID).toBe("google-id");
    expect(env.GITHUB_CLIENT_SECRET).toBe("github-secret");

    expect(() => parseAuthEnv(dev({ GOOGLE_CLIENT_ID: "google-id" }))).toThrow(
      /GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET/,
    );
    expect(() => parseAuthEnv(dev({ GITHUB_CLIENT_SECRET: "github-secret" }))).toThrow(
      /GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET/,
    );
  });
});
