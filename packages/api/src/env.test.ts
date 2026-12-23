import { describe, expect, it } from "vitest";
import { parseEnv } from "./env";

describe("parseEnv", () => {
  it("applies development defaults", () => {
    expect(parseEnv({})).toEqual({
      NODE_ENV: "development",
      LOG_LEVEL: "info",
      APP_URL: "http://localhost:3000",
      DEMO_MODE: false,
    });
  });

  it("accepts valid overrides", () => {
    expect(
      parseEnv({
        NODE_ENV: "production",
        LOG_LEVEL: "warn",
        APP_URL: "https://fairhour.example.com",
        DEMO_MODE: "true",
      }),
    ).toEqual({
      NODE_ENV: "production",
      LOG_LEVEL: "warn",
      APP_URL: "https://fairhour.example.com",
      DEMO_MODE: true,
    });
  });

  it("rejects an unknown log level", () => {
    expect(() => parseEnv({ LOG_LEVEL: "verbose" })).toThrow();
  });

  it("rejects an unknown node environment", () => {
    expect(() => parseEnv({ NODE_ENV: "staging" })).toThrow();
  });

  it("rejects an app URL that is not http or https", () => {
    expect(() => parseEnv({ APP_URL: "ftp://fairhour.example.com" })).toThrow();
    expect(() => parseEnv({ APP_URL: "not a url" })).toThrow();
  });

  it("rejects a DEMO_MODE other than true or false", () => {
    expect(() => parseEnv({ DEMO_MODE: "maybe" })).toThrow();
  });

  it("accepts a strong SHARE_LINK_SECRET and treats an empty value as unset", () => {
    const secret = "a".repeat(32);
    expect(parseEnv({ SHARE_LINK_SECRET: secret }).SHARE_LINK_SECRET).toBe(secret);
    expect(parseEnv({ SHARE_LINK_SECRET: "" }).SHARE_LINK_SECRET).toBeUndefined();
    expect(
      parseEnv({ NODE_ENV: "development", SHARE_LINK_SECRET: "short" }).SHARE_LINK_SECRET,
    ).toBe("short");
  });

  it("rejects a placeholder or short SHARE_LINK_SECRET", () => {
    expect(() =>
      parseEnv({ SHARE_LINK_SECRET: "replace-me-with-the-output-of-openssl-rand-base64-32" }),
    ).toThrow(/SHARE_LINK_SECRET/);
    expect(() => parseEnv({ NODE_ENV: "production", SHARE_LINK_SECRET: "too-short" })).toThrow(
      /SHARE_LINK_SECRET/,
    );
  });
});
