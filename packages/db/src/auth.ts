import { accounts, sessions, users, verifications } from "./schema/auth.ts";

/**
 * The Better Auth tables, keyed as `createDrizzleDatabase(db, authTables)` from `@fairhour/api`
 * expects. Exported so the wiring layer can build the adapter without reaching into the schema.
 */
export const authTables = { users, sessions, accounts, verifications } as const;
