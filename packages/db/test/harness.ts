import { randomUUID } from "node:crypto";
import postgres from "postgres";
import { createDatabaseClient, type DatabaseClient } from "../src/client.ts";
import { parseEnv } from "../src/env.ts";
import { migrateDatabase } from "../src/migrate.ts";

export interface TestDatabase {
  /** Name of the ephemeral database, unique to this test file. */
  readonly name: string;
  /** Connection string for the ephemeral database. */
  readonly url: string;
  /** Migrated client; `db` is the Drizzle instance, `sql` the underlying postgres.js pool. */
  readonly client: DatabaseClient;
  readonly db: DatabaseClient["db"];
  readonly sql: DatabaseClient["sql"];
  /** Close the client and drop the database. Safe to call once, after the tests. */
  drop(): Promise<void>;
}

function quoteIdentifier(value: string): string {
  return `"${value.replaceAll('"', '""')}"`;
}

function uniqueDatabaseName(): string {
  const suffix = randomUUID().replaceAll("-", "").slice(0, 12);
  return `fairhour_it_${process.pid.toString(36)}_${suffix}`;
}

async function dropDatabase(admin: postgres.Sql, name: string): Promise<void> {
  // FORCE also terminates connections a failed test forgot to close (PostgreSQL 13+).
  await admin.unsafe(`DROP DATABASE IF EXISTS ${quoteIdentifier(name)} WITH (FORCE)`);
}

/**
 * Give one test file a dedicated, empty database with the committed migrations applied.
 *
 * Every call creates a new database, so Vitest workers that run test files in parallel never share
 * state. The base database comes from `TEST_DATABASE_URL`, falling back to `DATABASE_URL` (the CI
 * service container sets only `DATABASE_URL`).
 *
 * ```ts
 * let database: TestDatabase;
 * beforeAll(async () => {
 *   database = await createTestDatabase();
 * });
 * afterAll(async () => {
 *   await database.drop();
 * });
 * ```
 */
export async function createTestDatabase(): Promise<TestDatabase> {
  const env = parseEnv();
  const baseUrl = new URL(env.TEST_DATABASE_URL ?? env.DATABASE_URL);
  const name = uniqueDatabaseName();
  const admin = postgres(baseUrl.toString(), { max: 1, onnotice: () => undefined });

  try {
    await admin.unsafe(`CREATE DATABASE ${quoteIdentifier(name)}`);
  } catch (error) {
    await admin.end({ timeout: 5 });
    throw error;
  }

  const url = new URL(baseUrl);
  url.pathname = `/${name}`;
  const client = createDatabaseClient({ ...env, DATABASE_URL: url.toString() });

  try {
    await migrateDatabase(client);
  } catch (error) {
    await client.close();
    await dropDatabase(admin, name);
    await admin.end({ timeout: 5 });
    throw error;
  }

  let dropped = false;
  return {
    name,
    url: url.toString(),
    client,
    db: client.db,
    sql: client.sql,
    drop: async () => {
      if (dropped) return;
      dropped = true;
      try {
        await client.close();
        await dropDatabase(admin, name);
      } finally {
        await admin.end({ timeout: 5 });
      }
    },
  };
}
