import { passkey, type PasskeyOptions } from "@better-auth/passkey";
import type { BetterAuthPlugin } from "better-auth";
import type { AuthEnv } from "./env";

/**
 * The Better Auth model name of the passkey table. `packages/db` exports it as `passkeys` and the
 * drizzle adapter in `createAuth` receives it through `authTables`, like the other auth models.
 */
export const PASSKEY_MODEL_NAME = "passkeys";

/**
 * Maps the plugin's camel-case model fields to the snake-case columns of
 * `packages/db/src/schema/auth.ts`, following `AUTH_TABLE_FIELD_MAP` for the other auth tables.
 */
export const PASSKEY_TABLE_FIELD_MAP = {
  publicKey: "public_key",
  userId: "user_id",
  credentialID: "credential_id",
  counter: "counter",
  deviceType: "device_type",
  backedUp: "backed_up",
  transports: "transports",
  createdAt: "created_at",
  aaguid: "aaguid",
  name: "name",
} as const;

/** The relying party name shown by authenticators (Touch ID, Windows Hello, password managers). */
export const PASSKEY_RP_NAME = "Fairhour";

/**
 * Options for the Better Auth passkey plugin. The relying-party id and origin come from the app URL
 * (WebAuthn requires the page's origin to match), and the schema names map to the columns of the
 * `passkeys` table.
 */
export function buildPasskeyOptions(env: AuthEnv): PasskeyOptions {
  const origin = new URL(env.APP_URL).origin;
  return {
    rpID: new URL(origin).hostname,
    rpName: PASSKEY_RP_NAME,
    origin,
    schema: {
      passkey: {
        modelName: PASSKEY_MODEL_NAME,
        fields: PASSKEY_TABLE_FIELD_MAP,
      },
    },
  };
}

/** The configured passkey plugin, ready to be added to `createAuthOptions`'s `plugins`. */
export function createPasskeyPlugin(env: AuthEnv): BetterAuthPlugin {
  return passkey(buildPasskeyOptions(env));
}
