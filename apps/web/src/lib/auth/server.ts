import {
  buildSocialProviders,
  createAuth,
  createDrizzleDatabase,
  createMagicLinkSender,
  parseAuthEnv,
  type Auth,
} from "@fairhour/api";
import { authTables } from "@fairhour/db";
import { headers } from "next/headers";
import { cache } from "react";

import { getDatabase } from "@/lib/db";

let auth: Auth | undefined;

/** The OAuth providers with credentials configured, in display order. */
export type OAuthProvider = "google" | "github";

/**
 * The process-wide Better Auth instance, wired to Postgres and the SMTP sender (Mailpit in
 * development). Created on first use: building the app needs no secrets.
 */
export function getAuth(): Auth {
  if (auth === undefined) {
    const env = parseAuthEnv();
    const { db } = getDatabase();
    const mailer = createMagicLinkSender({ env });
    auth = createAuth({
      database: createDrizzleDatabase(db, authTables),
      env,
      sendMagicLink: (context) => mailer.sendMagicLink(context),
    });
  }
  return auth;
}

/** Which OAuth buttons to show: only providers whose credentials are both set. */
export function configuredProviders(): readonly OAuthProvider[] {
  const providers = buildSocialProviders(parseAuthEnv());
  return (["google", "github"] as const).filter((provider) => provider in providers);
}

export interface SignedInUser {
  readonly id: string;
  readonly name: string;
  readonly email: string;
}

/**
 * The signed-in user of the current request, validated against the database session (not just
 * the cookie); null when signed out. Cached for the duration of one render.
 */
export const getSignedInUser = cache(async (): Promise<SignedInUser | null> => {
  const result = await getAuth().betterAuth.api.getSession({ headers: await headers() });
  if (result === null) return null;
  return { id: result.user.id, name: result.user.name, email: result.user.email };
});
