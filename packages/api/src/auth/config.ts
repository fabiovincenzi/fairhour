import { magicLink } from "better-auth/plugins";
import type { BetterAuthOptions } from "better-auth";
import type { AuthEnv } from "./env";
import { createPasskeyPlugin } from "./passkeys";

/** A magic-link email has already been built into a full URL by Better Auth; just deliver it. */
export interface MagicLinkContext {
  readonly email: string;
  readonly url: string;
}

/** Delivers a magic sign-in link to the user's inbox (SMTP/Mailpit in development). */
export type SendMagicLink = (context: MagicLinkContext) => Promise<void> | void;

/** The dependencies `createAuthOptions` needs beyond the environment. */
export interface AuthDeps {
  readonly sendMagicLink: SendMagicLink;
}

/** Session lifetime: 30 days, refreshed at most once a day. */
export const SESSION_EXPIRES_IN_SECONDS = 60 * 60 * 24 * 30;
export const SESSION_UPDATE_AGE_SECONDS = 60 * 60 * 24;

/**
 * How Better Auth's camel-case model fields map to the snake-case columns of
 * `packages/db/src/schema/auth.ts` (DATA-002). Only the fields whose column name differs from the
 * model field name are listed; `id`, `name`, `email`, `token`, `scope`, `password`, `identifier`
 * and `value` keep their names.
 */
export const AUTH_TABLE_FIELD_MAP = {
  user: {
    emailVerified: "email_verified",
    createdAt: "created_at",
    updatedAt: "updated_at",
  },
  session: {
    userId: "user_id",
    expiresAt: "expires_at",
    ipAddress: "ip_address",
    userAgent: "user_agent",
    createdAt: "created_at",
    updatedAt: "updated_at",
  },
  account: {
    userId: "user_id",
    accountId: "account_id",
    providerId: "provider_id",
    accessToken: "access_token",
    refreshToken: "refresh_token",
    idToken: "id_token",
    accessTokenExpiresAt: "access_token_expires_at",
    refreshTokenExpiresAt: "refresh_token_expires_at",
    createdAt: "created_at",
    updatedAt: "updated_at",
  },
  verification: {
    expiresAt: "expires_at",
    createdAt: "created_at",
    updatedAt: "updated_at",
  },
} as const;

/** The plural table names Better Auth uses (the DATA-002 schema defines `users`, `sessions`, …). */
export const AUTH_TABLE_MODEL_NAMES = {
  user: "users",
  session: "sessions",
  account: "accounts",
  verification: "verifications",
} as const;

export type SocialProviders = NonNullable<BetterAuthOptions["socialProviders"]>;

/**
 * The OAuth providers to enable. A provider is enabled only when both of its credentials are set,
 * so `.env.example`'s empty placeholders keep Google and GitHub sign-in off until the operator
 * configures them.
 */
export function buildSocialProviders(env: AuthEnv): SocialProviders {
  const providers: SocialProviders = {};
  if (env.GOOGLE_CLIENT_ID !== undefined && env.GOOGLE_CLIENT_SECRET !== undefined) {
    providers.google = { clientId: env.GOOGLE_CLIENT_ID, clientSecret: env.GOOGLE_CLIENT_SECRET };
  }
  if (env.GITHUB_CLIENT_ID !== undefined && env.GITHUB_CLIENT_SECRET !== undefined) {
    providers.github = { clientId: env.GITHUB_CLIENT_ID, clientSecret: env.GITHUB_CLIENT_SECRET };
  }
  return providers;
}

/**
 * Build the Better Auth options, minus the database adapter (which the caller injects, so this stays
 * pure and testable). Sessions live in the adapter's database, cookies are secure in production,
 * CSRF protection keeps its Better Auth default (on), and OAuth providers are added only when their
 * credentials are present.
 */
export function createAuthOptions(env: AuthEnv, deps: AuthDeps): BetterAuthOptions {
  return {
    appName: "fairhour",
    baseURL: env.APP_URL,
    secret: env.BETTER_AUTH_SECRET,
    emailAndPassword: { enabled: false },
    user: {
      modelName: AUTH_TABLE_MODEL_NAMES.user,
      fields: AUTH_TABLE_FIELD_MAP.user,
    },
    session: {
      modelName: AUTH_TABLE_MODEL_NAMES.session,
      fields: AUTH_TABLE_FIELD_MAP.session,
      expiresIn: SESSION_EXPIRES_IN_SECONDS,
      updateAge: SESSION_UPDATE_AGE_SECONDS,
    },
    account: {
      modelName: AUTH_TABLE_MODEL_NAMES.account,
      fields: AUTH_TABLE_FIELD_MAP.account,
    },
    verification: {
      modelName: AUTH_TABLE_MODEL_NAMES.verification,
      fields: AUTH_TABLE_FIELD_MAP.verification,
    },
    socialProviders: buildSocialProviders(env),
    advanced: {
      useSecureCookies: env.NODE_ENV === "production",
    },
    plugins: [
      magicLink({
        sendMagicLink: ({ email, url }) => deps.sendMagicLink({ email, url }),
      }),
      ...(env.DEMO_MODE ? [] : [createPasskeyPlugin(env)]),
    ],
  };
}
