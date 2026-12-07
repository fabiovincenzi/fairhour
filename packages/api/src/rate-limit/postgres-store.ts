import { z } from "zod";
import type { RateLimitIncrement, RateLimitStore } from "./types";

/** Name of the counter table created on first use. */
export const RATE_LIMIT_TABLE = "rate_limit_counters";

/**
 * The subset of a postgres.js client the store needs. Declaring it here keeps `@fairhour/api` free
 * of a database dependency: the wiring layer passes the same `sql` client it gives the health check.
 */
export interface RateLimitSql {
  unsafe(query: string, parameters?: unknown[]): Promise<unknown>;
}

/**
 * A shared counter table. `window_start` identifies the fixed window; an upsert increments it or
 * resets it when the window moved on, in one atomic statement, so instances cannot race.
 */
const CREATE_TABLE_SQL = `
create table if not exists ${RATE_LIMIT_TABLE} (
  key text primary key,
  window_start timestamptz not null,
  count integer not null check (count >= 0)
)`;

const INCREMENT_SQL = `
insert into ${RATE_LIMIT_TABLE} (key, window_start, count)
values ($1, $2, 1)
on conflict (key) do update set
  count = case
    when ${RATE_LIMIT_TABLE}.window_start = excluded.window_start then ${RATE_LIMIT_TABLE}.count + 1
    else 1
  end,
  window_start = excluded.window_start
returning count`;

const incrementRowSchema = z.object({ count: z.coerce.number().int().nonnegative() });

export interface PostgresRateLimitStore extends RateLimitStore {
  /** Create the table ahead of the first request; `increment` calls it lazily as well. */
  init(): Promise<void>;
}

/**
 * PostgreSQL-backed fixed-window counters for deployments with more than one instance. The table
 * is created on first use (`CREATE TABLE IF NOT EXISTS`), so no migration is needed for this
 * operational, non-tenant table.
 */
export function createPostgresRateLimitStore(sql: RateLimitSql): PostgresRateLimitStore {
  let ready: Promise<void> | undefined;

  const init = (): Promise<void> => {
    ready ??= sql.unsafe(CREATE_TABLE_SQL).then(
      () => undefined,
      (error: unknown) => {
        // Do not cache a failure: a transient database error must not disable limiting forever.
        ready = undefined;
        throw error;
      },
    );
    return ready;
  };

  return {
    init,
    async increment({ key, windowStart }: RateLimitIncrement): Promise<number> {
      await init();
      const rows = await sql.unsafe(INCREMENT_SQL, [key, new Date(windowStart)]);
      const row = incrementRowSchema.safeParse(Array.isArray(rows) ? rows[0] : undefined);
      if (!row.success) {
        throw new Error("Invalid rate limit counter row from PostgreSQL");
      }
      return row.data.count;
    },
  };
}
