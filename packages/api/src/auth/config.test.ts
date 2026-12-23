import { describe, expect, it } from "vitest";
import type { AuthEnv } from "./env";
import { parseAuthEnv } from "./env";
import {
  AUTH_TABLE_FIELD_MAP,
  AUTH_TABLE_MODEL_NAMES,
  buildSocialProviders,
  createAuthOptions,
  SESSION_EXPIRES_IN_SECONDS,
  SESSION_UPDATE_AGE_SECONDS,
} from "./config";

const noop = (): void => undefined;

function env(overrides: Record<string, string | undefined> = {}): AuthEnv {
  return parseAuthEnv({
    BETTER_AUTH_SECRET: "s".repeat(32),
    ...overrides,
  });
}

describe("buildSocialProviders", () => {
  it("enables a provider only when both credentials are set", () => {
    expect(buildSocialProviders(env())).toEqual({});
    expect(
      buildSocialProviders(env({ GOOGLE_CLIENT_ID: "id", GOOGLE_CLIENT_SECRET: "secret" })),
    ).toEqual({ google: { clientId: "id", clientSecret: "secret" } });
    expect(
      buildSocialProviders(env({ GITHUB_CLIENT_ID: "id", GITHUB_CLIENT_SECRET: "secret" })),
    ).toEqual({ github: { clientId: "id", clientSecret: "secret" } });
  });

  it("treats a missing id or secret as off", () => {
    expect(buildSocialProviders(env({ GOOGLE_CLIENT_ID: "id" }))).toEqual({});
    expect(buildSocialProviders(env({ GOOGLE_CLIENT_SECRET: "secret" }))).toEqual({});
    expect(buildSocialProviders(env({ GITHUB_CLIENT_ID: "id" }))).toEqual({});
    expect(buildSocialProviders(env({ GITHUB_CLIENT_SECRET: "secret" }))).toEqual({});
  });

  it("enables both providers independently", () => {
    const providers = buildSocialProviders(
      env({
        GOOGLE_CLIENT_ID: "gid",
        GOOGLE_CLIENT_SECRET: "gsecret",
        GITHUB_CLIENT_ID: "hid",
        GITHUB_CLIENT_SECRET: "hsecret",
      }),
    );
    expect(Object.keys(providers).sort()).toEqual(["github", "google"]);
  });
});

describe("createAuthOptions", () => {
  it("sets the secret, base URL and app name", () => {
    const options = createAuthOptions(env({ APP_URL: "https://fairhour.example.com" }), {
      sendMagicLink: noop,
    });
    expect(options.secret).toBe("s".repeat(32));
    expect(options.baseURL).toBe("https://fairhour.example.com");
    expect(options.appName).toBe("fairhour");
  });

  it("maps Better Auth fields to the snake-case auth columns", () => {
    const options = createAuthOptions(env(), { sendMagicLink: noop });

    expect(options.user?.modelName).toBe(AUTH_TABLE_MODEL_NAMES.user);
    expect(options.user?.fields).toEqual(AUTH_TABLE_FIELD_MAP.user);
    expect(options.session?.modelName).toBe(AUTH_TABLE_MODEL_NAMES.session);
    expect(options.session?.fields).toEqual(AUTH_TABLE_FIELD_MAP.session);
    expect(options.account?.modelName).toBe(AUTH_TABLE_MODEL_NAMES.account);
    expect(options.account?.fields).toEqual(AUTH_TABLE_FIELD_MAP.account);
    expect(options.verification?.modelName).toBe(AUTH_TABLE_MODEL_NAMES.verification);
    expect(options.verification?.fields).toEqual(AUTH_TABLE_FIELD_MAP.verification);

    expect(options.user?.fields?.emailVerified).toBe("email_verified");
    expect(options.session?.fields?.userId).toBe("user_id");
    expect(options.account?.fields?.providerId).toBe("provider_id");
    expect(options.verification?.fields?.expiresAt).toBe("expires_at");
  });

  it("sets the session lifetime and refresh age", () => {
    const options = createAuthOptions(env(), { sendMagicLink: noop });
    expect(options.session?.expiresIn).toBe(SESSION_EXPIRES_IN_SECONDS);
    expect(options.session?.updateAge).toBe(SESSION_UPDATE_AGE_SECONDS);
  });

  it("disables email and password sign-in", () => {
    const options = createAuthOptions(env(), { sendMagicLink: noop });
    expect(options.emailAndPassword?.enabled).toBe(false);
  });

  it("registers the magic-link and passkey plugins", () => {
    const options = createAuthOptions(env(), { sendMagicLink: noop });
    expect(options.plugins?.map((plugin) => plugin.id)).toEqual(["magic-link", "passkey"]);
  });

  it("disables passkey management in demo mode", () => {
    const options = createAuthOptions(env({ DEMO_MODE: "true" }), { sendMagicLink: noop });
    expect(options.plugins?.map((plugin) => plugin.id)).toEqual(["magic-link"]);
  });

  it("adds OAuth providers only when configured", () => {
    const without = createAuthOptions(env(), { sendMagicLink: noop });
    expect(without.socialProviders).toEqual({});

    const withGoogle = createAuthOptions(
      env({ GOOGLE_CLIENT_ID: "gid", GOOGLE_CLIENT_SECRET: "gsecret" }),
      { sendMagicLink: noop },
    );
    expect(Object.keys(withGoogle.socialProviders ?? {})).toEqual(["google"]);
  });

  it("forces secure cookies in production and leaves CSRF protection on", () => {
    const dev = createAuthOptions(env(), { sendMagicLink: noop });
    expect(dev.advanced?.useSecureCookies).toBe(false);
    expect(dev.advanced?.disableCSRFCheck).toBeUndefined();

    const prod = createAuthOptions(env({ NODE_ENV: "production" }), { sendMagicLink: noop });
    expect(prod.advanced?.useSecureCookies).toBe(true);
    expect(prod.advanced?.disableCSRFCheck).toBeUndefined();
  });
});
