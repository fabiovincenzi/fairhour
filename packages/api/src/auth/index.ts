import { betterAuth, type BetterAuthOptions, type DBAdapterInstance } from "better-auth";
import { drizzleAdapter, type DB } from "better-auth/adapters/drizzle";
import type { SessionResolver } from "../context";
import { createAuthOptions, type SendMagicLink } from "./config";
import type { AuthEnv } from "./env";
import { createSessionResolver, type WorkspaceLookup } from "./session-resolver";

/** Options for {@link createAuth}: the database adapter, the environment and the email sender. */
export interface CreateAuthOptions {
  readonly database: DBAdapterInstance;
  readonly env: AuthEnv;
  readonly sendMagicLink: SendMagicLink;
  /** Resolves the request's workspace from the user's memberships (DATA-008); omitted → none. */
  readonly workspaceLookup?: WorkspaceLookup;
}

/** Everything the wiring layer needs to serve Better Auth and resolve sessions. */
export interface Auth {
  /** The Better Auth instance. */
  readonly betterAuth: ReturnType<typeof betterAuth>;
  /** Serve a Better Auth request (`/api/auth/**`): sign-in, callback, sign-out, … */
  readonly handler: (request: Request) => Promise<Response>;
  /** The API's `SessionResolver`, backed by Better Auth's session lookup. */
  readonly sessionResolver: SessionResolver;
}

/**
 * Create the authentication layer. The database adapter is injected (the production wiring passes
 * `createDrizzleDatabase(db, schema)`), so this factory has no database dependency of its own and
 * tests can run it against an in-memory adapter.
 */
export function createAuth({
  database,
  env,
  sendMagicLink,
  workspaceLookup,
}: CreateAuthOptions): Auth {
  const options: BetterAuthOptions = {
    ...createAuthOptions(env, { sendMagicLink }),
    database,
  };
  const auth = betterAuth(options);

  return {
    betterAuth: auth,
    handler: (request) => auth.handler(request),
    sessionResolver: createSessionResolver(async (headers) => {
      const result = await auth.api.getSession({ headers });
      if (result === null) return null;
      return {
        id: result.session.id,
        userId: result.session.userId,
        expiresAt: result.session.expiresAt,
      };
    }, workspaceLookup),
  };
}

/**
 * Build the Better Auth database adapter for the DATA-002 auth tables. `db` is a Drizzle instance
 * and `schema` its `{ users, sessions, accounts, verifications }` tables; both come from
 * `@fairhour/db` at the wiring layer.
 */
export function createDrizzleDatabase(
  db: DB,
  schema: Record<string, unknown>,
): ReturnType<typeof drizzleAdapter> {
  return drizzleAdapter(db, { provider: "pg", schema });
}

export * from "./config";
export * from "./email";
export * from "./env";
export * from "./passkeys";
export * from "./session-resolver";
