import type { BetterAuthOptions } from "better-auth";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { magicLink } from "better-auth/plugins";
import { accounts, sessions, users, verifications, type Database } from "@fairhour/db";
import type { AuthEnv } from "./env";
import { createMagicLinkSender, createSmtpTransport, type MagicLinkSender } from "./mailer";

type SocialProviders = NonNullable<BetterAuthOptions["socialProviders"]>;

/** Build the configured OAuth providers; a provider is enabled only when both values are set. */
export function socialProvidersFromEnv(env: AuthEnv): SocialProviders | undefined {
  const providers: SocialProviders = {};

  if (env.GOOGLE_CLIENT_ID !== undefined && env.GOOGLE_CLIENT_SECRET !== undefined) {
    providers.google = {
      clientId: env.GOOGLE_CLIENT_ID,
      clientSecret: env.GOOGLE_CLIENT_SECRET,
    };
  }

  if (env.GITHUB_CLIENT_ID !== undefined && env.GITHUB_CLIENT_SECRET !== undefined) {
    providers.github = {
      clientId: env.GITHUB_CLIENT_ID,
      clientSecret: env.GITHUB_CLIENT_SECRET,
    };
  }

  return Object.keys(providers).length === 0 ? undefined : providers;
}

/**
 * The provider-independent Better Auth options. Database sessions live in PostgreSQL through the
 * Drizzle adapter added by {@link createAuth}; cookies are HttpOnly, SameSite=Lax and Secure on
 * HTTPS (and always in production), and Better Auth's origin check protects state-changing
 * requests with the app URL as the only trusted origin.
 */
export function createAuthOptions(env: AuthEnv, sendMagicLink: MagicLinkSender): BetterAuthOptions {
  const secureCookies = env.NODE_ENV === "production" || new URL(env.APP_URL).protocol === "https:";
  const providers = socialProvidersFromEnv(env);

  return {
    appName: "Fairhour",
    baseURL: env.APP_URL,
    basePath: "/api/auth",
    secret: env.BETTER_AUTH_SECRET,
    trustedOrigins: [env.APP_URL],
    emailAndPassword: { enabled: false },
    session: {
      expiresIn: 60 * 60 * 24 * 30,
      updateAge: 60 * 60 * 24,
    },
    advanced: {
      useSecureCookies: secureCookies,
      disableCSRFCheck: false,
      defaultCookieAttributes: {
        httpOnly: true,
        sameSite: "lax",
        secure: secureCookies,
        path: "/",
      },
    },
    ...(providers === undefined ? {} : { socialProviders: providers }),
    plugins: [
      magicLink({
        expiresIn: 60 * 10,
        storeToken: "hashed",
        sendMagicLink,
      }),
    ],
  };
}

export interface CreateAuthOptions {
  readonly env: AuthEnv;
  readonly db: Database;
  /** Override the email sender (tests, or a different delivery channel). */
  readonly sendMagicLink?: MagicLinkSender;
}

/** The auth tables as the Drizzle adapter expects them (plural model names). */
const authSchema = { users, sessions, accounts, verifications };

/**
 * Build the Better Auth instance: database sessions on the DATA-002 tables, magic links sent over
 * SMTP (Mailpit in development) and the OAuth providers configured in the environment.
 */
export function createAuth({ env, db, sendMagicLink }: CreateAuthOptions) {
  const sender =
    sendMagicLink ??
    createMagicLinkSender({
      transport: createSmtpTransport(env),
      from: env.SMTP_FROM,
    });

  return betterAuth({
    ...createAuthOptions(env, sender),
    database: drizzleAdapter(db, {
      provider: "pg",
      schema: authSchema,
      usePlural: true,
      transaction: true,
    }),
  });
}

export type Auth = ReturnType<typeof createAuth>;
