import { describe, expect, it } from "vitest";
import { parseAuthEnv, PLACEHOLDER_PREFIX, SECRET_MIN_LENGTH } from "./env";

const secret = (length = SECRET_MIN_LENGTH): string => "s".repeat(length);

describe("parseAuthEnv", () => {
  it("applies development defaults", () => {
    expect(parseAuthEnv({ BETTER_AUTH_SECRET: secret() })).toEqual({
      NODE_ENV: "development",
      APP_URL: "http://localhost:3000",
      BETTER_AUTH_SECRET: secret(),
      GOOGLE_CLIENT_ID: undefined,
      GOOGLE_CLIENT_SECRET: undefined,
      GITHUB_CLIENT_ID: undefined,
      GITHUB_CLIENT_SECRET: undefined,
      SMTP_HOST: "localhost",
      SMTP_PORT: 1025,
      SMTP_USER: undefined,
      SMTP_PASSWORD: undefined,
      SMTP_FROM: "Fairhour <no-reply@fairhour.localhost>",
      DEMO_MODE: false,
    });
  });

  it("accepts valid overrides and empty values become undefined", () => {
    expect(
      parseAuthEnv({
        NODE_ENV: "production",
        APP_URL: "https://fairhour.example.com",
        BETTER_AUTH_SECRET: secret(),
        GOOGLE_CLIENT_ID: "google-id",
        GOOGLE_CLIENT_SECRET: secret(),
        GITHUB_CLIENT_ID: "",
        GITHUB_CLIENT_SECRET: "",
        SMTP_HOST: "smtp.example.com",
        SMTP_PORT: "587",
        SMTP_USER: "",
        SMTP_PASSWORD: "",
        SMTP_FROM: "Fairhour <no-reply@example.com>",
      }),
    ).toEqual({
      NODE_ENV: "production",
      APP_URL: "https://fairhour.example.com",
      BETTER_AUTH_SECRET: secret(),
      GOOGLE_CLIENT_ID: "google-id",
      GOOGLE_CLIENT_SECRET: secret(),
      GITHUB_CLIENT_ID: undefined,
      GITHUB_CLIENT_SECRET: undefined,
      SMTP_HOST: "smtp.example.com",
      SMTP_PORT: 587,
      SMTP_USER: undefined,
      SMTP_PASSWORD: undefined,
      SMTP_FROM: "Fairhour <no-reply@example.com>",
      DEMO_MODE: false,
    });
  });

  it("enables demo mode from DEMO_MODE=true", () => {
    expect(parseAuthEnv({ BETTER_AUTH_SECRET: secret(), DEMO_MODE: "true" }).DEMO_MODE).toBe(true);
  });

  it("requires a secret", () => {
    expect(() => parseAuthEnv({})).toThrow(/BETTER_AUTH_SECRET/);
    expect(() => parseAuthEnv({ BETTER_AUTH_SECRET: "" })).toThrow(/BETTER_AUTH_SECRET/);
  });

  it(`rejects a placeholder secret in every environment`, () => {
    const placeholder = `${PLACEHOLDER_PREFIX}-openssl-rand-base64-32`;
    expect(() => parseAuthEnv({ BETTER_AUTH_SECRET: placeholder })).toThrow(/BETTER_AUTH_SECRET/);
    expect(() => parseAuthEnv({ NODE_ENV: "production", BETTER_AUTH_SECRET: placeholder })).toThrow(
      /BETTER_AUTH_SECRET/,
    );
    expect(() =>
      parseAuthEnv({
        BETTER_AUTH_SECRET: secret(),
        GOOGLE_CLIENT_SECRET: `${PLACEHOLDER_PREFIX}-google`,
      }),
    ).toThrow(/GOOGLE_CLIENT_SECRET/);
    expect(() =>
      parseAuthEnv({
        BETTER_AUTH_SECRET: secret(),
        GITHUB_CLIENT_SECRET: `${PLACEHOLDER_PREFIX}-github`,
      }),
    ).toThrow(/GITHUB_CLIENT_SECRET/);
  });

  it("allows a short secret outside production", () => {
    expect(parseAuthEnv({ BETTER_AUTH_SECRET: "dev-secret" }).BETTER_AUTH_SECRET).toBe(
      "dev-secret",
    );
  });

  it("rejects a secret shorter than the minimum in production", () => {
    const short = "s".repeat(SECRET_MIN_LENGTH - 1);
    expect(() => parseAuthEnv({ NODE_ENV: "production", BETTER_AUTH_SECRET: short })).toThrow(
      /at least/,
    );
    expect(() =>
      parseAuthEnv({
        NODE_ENV: "production",
        BETTER_AUTH_SECRET: secret(),
        GOOGLE_CLIENT_SECRET: "short-google-secret",
      }),
    ).toThrow(/GOOGLE_CLIENT_SECRET/);
    expect(() =>
      parseAuthEnv({
        NODE_ENV: "production",
        BETTER_AUTH_SECRET: secret(),
        GITHUB_CLIENT_SECRET: "short-github-secret",
      }),
    ).toThrow(/GITHUB_CLIENT_SECRET/);
  });

  it("accepts a long enough secret in production", () => {
    expect(parseAuthEnv({ NODE_ENV: "production", BETTER_AUTH_SECRET: secret() }).NODE_ENV).toBe(
      "production",
    );
  });

  it("rejects an app URL that is not http or https", () => {
    expect(() =>
      parseAuthEnv({ BETTER_AUTH_SECRET: secret(), APP_URL: "ftp://fairhour.example.com" }),
    ).toThrow();
  });

  it("rejects an unknown node environment", () => {
    expect(() => parseAuthEnv({ BETTER_AUTH_SECRET: secret(), NODE_ENV: "staging" })).toThrow();
  });
});
