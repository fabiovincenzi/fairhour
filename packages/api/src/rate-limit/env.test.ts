import { describe, expect, it } from "vitest";
import { parseRateLimitEnv, rateLimitRules } from "./env";

describe("parseRateLimitEnv", () => {
  it("applies the documented development defaults", () => {
    expect(parseRateLimitEnv({})).toEqual({
      RATE_LIMIT_AUTH_MAX: 10,
      RATE_LIMIT_AUTH_WINDOW_SECONDS: 60,
      RATE_LIMIT_API_MAX: 300,
      RATE_LIMIT_API_WINDOW_SECONDS: 60,
      RATE_LIMIT_STORE: "memory",
    });
  });

  it("reads string values and the postgres store", () => {
    expect(
      parseRateLimitEnv({
        RATE_LIMIT_AUTH_MAX: "5",
        RATE_LIMIT_AUTH_WINDOW_SECONDS: "30",
        RATE_LIMIT_API_MAX: "1000",
        RATE_LIMIT_API_WINDOW_SECONDS: "120",
        RATE_LIMIT_STORE: "postgres",
      }),
    ).toEqual({
      RATE_LIMIT_AUTH_MAX: 5,
      RATE_LIMIT_AUTH_WINDOW_SECONDS: 30,
      RATE_LIMIT_API_MAX: 1000,
      RATE_LIMIT_API_WINDOW_SECONDS: 120,
      RATE_LIMIT_STORE: "postgres",
    });
  });

  it("rejects zero, negative and fractional limits", () => {
    expect(() => parseRateLimitEnv({ RATE_LIMIT_AUTH_MAX: "0" })).toThrow();
    expect(() => parseRateLimitEnv({ RATE_LIMIT_AUTH_MAX: "-1" })).toThrow();
    expect(() => parseRateLimitEnv({ RATE_LIMIT_API_MAX: "1.5" })).toThrow();
    expect(() => parseRateLimitEnv({ RATE_LIMIT_AUTH_WINDOW_SECONDS: "" })).toThrow();
    expect(() => parseRateLimitEnv({ RATE_LIMIT_API_WINDOW_SECONDS: "soon" })).toThrow();
  });

  it("rejects an unknown store", () => {
    expect(() => parseRateLimitEnv({ RATE_LIMIT_STORE: "redis" })).toThrow();
  });
});

describe("rateLimitRules", () => {
  it("maps the env values to the auth and API scopes", () => {
    expect(
      rateLimitRules({
        RATE_LIMIT_AUTH_MAX: 5,
        RATE_LIMIT_AUTH_WINDOW_SECONDS: 30,
        RATE_LIMIT_API_MAX: 1000,
        RATE_LIMIT_API_WINDOW_SECONDS: 120,
        RATE_LIMIT_STORE: "memory",
      }),
    ).toEqual({
      auth: { limit: 5, windowSeconds: 30 },
      api: { limit: 1000, windowSeconds: 120 },
    });
  });
});
