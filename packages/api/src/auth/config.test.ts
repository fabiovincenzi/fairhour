import type { Database } from "@fairhour/db";
import { describe, expect, it, vi } from "vitest";
import { createAuth, createAuthOptions, socialProvidersFromEnv } from "./config";
import { parseAuthEnv } from "./env";

const secret = "a".repeat(32);
const sendMagicLink = vi.fn(() => Promise.resolve());

function env(overrides: Record<string, string | undefined> = {}) {
  return parseAuthEnv({ NODE_ENV: "test", BETTER_AUTH_SECRET: secret, ...overrides });
}

describe("socialProvidersFromEnv", () => {
  it("returns undefined when no provider is configured", () => {
    expect(socialProvidersFromEnv(env())).toBeUndefined();
  });

  it("enables only the providers with a complete credential pair", () => {
    expect(
      socialProvidersFromEnv(
        env({ GOOGLE_CLIENT_ID: "google-id", GOOGLE_CLIENT_SECRET: "google-secret" }),
      ),
    ).toEqual({ google: { clientId: "google-id", clientSecret: "google-secret" } });

    expect(
      socialProvidersFromEnv(
        env({ GITHUB_CLIENT_ID: "github-id", GITHUB_CLIENT_SECRET: "github-secret" }),
      ),
    ).toEqual({ github: { clientId: "github-id", clientSecret: "github-secret" } });

    expect(
      socialProvidersFromEnv(
        env({
          GOOGLE_CLIENT_ID: "google-id",
          GOOGLE_CLIENT_SECRET: "google-secret",
          GITHUB_CLIENT_ID: "github-id",
          GITHUB_CLIENT_SECRET: "github-secret",
        }),
      ),
    ).toEqual({
      google: { clientId: "google-id", clientSecret: "google-secret" },
      github: { clientId: "github-id", clientSecret: "github-secret" },
    });
  });
});

describe("createAuthOptions", () => {
  it("configures database sessions, magic links and CSRF-safe cookies", () => {
    const options = createAuthOptions(env({ APP_URL: "http://localhost:3000" }), sendMagicLink);

    expect(options.baseURL).toBe("http://localhost:3000");
    expect(options.basePath).toBe("/api/auth");
    expect(options.secret).toBe(secret);
    expect(options.trustedOrigins).toEqual(["http://localhost:3000"]);
    expect(options.emailAndPassword).toEqual({ enabled: false });
    expect(options.session?.expiresIn).toBe(60 * 60 * 24 * 30);
    expect(options.session?.updateAge).toBe(60 * 60 * 24);
    expect(options.socialProviders).toBeUndefined();
    expect(options.plugins).toHaveLength(1);
    expect(options.plugins?.[0]?.id).toBe("magic-link");
    expect(options.advanced).toMatchObject({
      useSecureCookies: false,
      disableCSRFCheck: false,
      defaultCookieAttributes: {
        httpOnly: true,
        sameSite: "lax",
        secure: false,
        path: "/",
      },
    });
  });

  it("keeps cookies secure over HTTPS and in production", () => {
    const https = createAuthOptions(
      env({ APP_URL: "https://fairhour.example.com" }),
      sendMagicLink,
    );
    expect(https.advanced?.useSecureCookies).toBe(true);
    expect(https.advanced?.defaultCookieAttributes?.secure).toBe(true);

    const production = createAuthOptions(
      env({ NODE_ENV: "production", APP_URL: "http://fairhour.example.com" }),
      sendMagicLink,
    );
    expect(production.advanced?.useSecureCookies).toBe(true);
  });

  it("passes the configured OAuth providers to Better Auth", () => {
    const options = createAuthOptions(
      env({
        GOOGLE_CLIENT_ID: "google-id",
        GOOGLE_CLIENT_SECRET: "google-secret",
        GITHUB_CLIENT_ID: "github-id",
        GITHUB_CLIENT_SECRET: "github-secret",
      }),
      sendMagicLink,
    );

    expect(options.socialProviders).toEqual({
      google: { clientId: "google-id", clientSecret: "google-secret" },
      github: { clientId: "github-id", clientSecret: "github-secret" },
    });
  });
});

describe("createAuth", () => {
  it("builds a Better Auth instance with the Drizzle adapter", () => {
    const auth = createAuth({
      env: env(),
      db: {} as unknown as Database,
      sendMagicLink,
    });

    expect(typeof auth.handler).toBe("function");
    expect(typeof auth.api.getSession).toBe("function");
  });
});
