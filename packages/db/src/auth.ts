import { accounts, passkeys, sessions, users, verifications } from "./schema/auth.ts";

/**
 * The Better Auth tables, keyed as `createDrizzleDatabase(db, authTables)` from `@fairhour/api`
 * expects. Exported so the wiring layer can build the adapter without reaching into the schema.
 * `passkeys` is the table of the passkey plugin (DATA-007).
 */
export const authTables = { users, sessions, accounts, verifications, passkeys } as const;
