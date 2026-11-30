import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import type { Env } from "./env.ts";

export type Database = ReturnType<typeof drizzle<Record<string, never>>>;

/** A Drizzle database, its postgres.js pool and an explicit close for scripts and tests. */
export interface DatabaseClient {
  readonly db: Database;
  readonly sql: postgres.Sql;
  close(): Promise<void>;
}

/** Create the application database client. postgres.js connects lazily on the first query. */
export function createDatabaseClient(env: Env): DatabaseClient {
  const sql = postgres(env.DATABASE_URL, { max: env.DATABASE_POOL_SIZE });
  const db = drizzle(sql);
  return {
    db,
    sql,
    close: async () => {
      await sql.end({ timeout: 5 });
    },
  };
}
