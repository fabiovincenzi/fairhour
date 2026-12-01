import { randomUUID } from "node:crypto";
import { readdir } from "node:fs/promises";
import postgres from "postgres";
import { describe, expect, it } from "vitest";
import { createDatabaseClient } from "../src/client.ts";
import { parseEnv } from "../src/env.ts";
import {
  isMigrateOnBootEnabled,
  migrateDatabase,
  migrateOnBoot,
  migrationsFolder,
} from "../src/migrate.ts";

interface EmptyDatabase {
  readonly url: string;
  drop(): Promise<void>;
}

interface CountRow {
  count: number;
}

interface MigrationRow {
  createdAt: string;
}

function quoteIdentifier(value: string): string {
  return `"${value.replaceAll('"', '""')}"`;
}

async function createEmptyDatabase(): Promise<EmptyDatabase> {
  const env = parseEnv();
  const baseUrl = new URL(env.TEST_DATABASE_URL ?? env.DATABASE_URL);
  const suffix = randomUUID().replaceAll("-", "").slice(0, 12);
  const name = `fairhour_migrate_${process.pid.toString(36)}_${suffix}`;
  const admin = postgres(baseUrl.toString(), { max: 1, onnotice: () => undefined });

  try {
    await admin.unsafe(`CREATE DATABASE ${quoteIdentifier(name)}`);
  } catch (error) {
    await admin.end({ timeout: 5 });
    throw error;
  }

  const url = new URL(baseUrl);
  url.pathname = `/${name}`;

  return {
    url: url.toString(),
    drop: async () => {
      try {
        await admin.unsafe(`DROP DATABASE IF EXISTS ${quoteIdentifier(name)} WITH (FORCE)`);
      } finally {
        await admin.end({ timeout: 5 });
      }
    },
  };
}

async function countCommittedMigrations(): Promise<number> {
  const files = await readdir(migrationsFolder);
  return files.filter((file) => file.endsWith(".sql")).length;
}

describe("migrateDatabase", () => {
  it("applies the committed SQL in order and is idempotent to re-run", async () => {
    const database = await createEmptyDatabase();
    const env = parseEnv();
    const client = createDatabaseClient({
      ...env,
      DATABASE_URL: database.url,
      DATABASE_POOL_SIZE: 1,
    });

    try {
      await migrateDatabase(client);

      const rows = await client.sql<MigrationRow[]>`
        select created_at as "createdAt"
        from drizzle.__drizzle_migrations
        order by id
      `;
      expect(rows).toHaveLength(await countCommittedMigrations());

      const timestamps = rows.map((row) => Number(row.createdAt));
      expect(timestamps).toEqual([...timestamps].sort((left, right) => left - right));

      await migrateDatabase(client);
      const [after = { count: -1 }] = await client.sql<CountRow[]>`
        select count(*)::int as count from drizzle.__drizzle_migrations
      `;
      expect(after.count).toBe(rows.length);
    } finally {
      await client.close();
      await database.drop();
    }
  });

  it("serializes two concurrent runners on the same database", async () => {
    const database = await createEmptyDatabase();
    const env = parseEnv();
    const first = createDatabaseClient({
      ...env,
      DATABASE_URL: database.url,
      DATABASE_POOL_SIZE: 1,
    });
    const second = createDatabaseClient({
      ...env,
      DATABASE_URL: database.url,
      DATABASE_POOL_SIZE: 1,
    });

    try {
      await Promise.all([migrateDatabase(first), migrateDatabase(second)]);

      const [applied] = await first.sql<CountRow[]>`
        select count(*)::int as count from drizzle.__drizzle_migrations
      `;
      expect(applied?.count).toBe(await countCommittedMigrations());
    } finally {
      await first.close();
      await second.close();
      await database.drop();
    }
  });
});

describe("migrateOnBoot", () => {
  it("does nothing when MIGRATE_ON_BOOT is false or unset", async () => {
    const database = await createEmptyDatabase();
    const env = parseEnv();
    const client = createDatabaseClient({
      ...env,
      DATABASE_URL: database.url,
      DATABASE_POOL_SIZE: 1,
    });

    try {
      expect(
        await migrateOnBoot({
          env: { ...env, DATABASE_URL: database.url, DATABASE_POOL_SIZE: 1 },
          source: {},
        }),
      ).toBe(false);
      expect(
        await migrateOnBoot({
          env: { ...env, DATABASE_URL: database.url, DATABASE_POOL_SIZE: 1 },
          source: { MIGRATE_ON_BOOT: "false" },
        }),
      ).toBe(false);

      const [migrations] = await client.sql<{ present: boolean }[]>`
        select to_regclass('drizzle.__drizzle_migrations') is not null as present
      `;
      expect(migrations?.present).toBe(false);
    } finally {
      await client.close();
      await database.drop();
    }
  });

  it("applies migrations when MIGRATE_ON_BOOT is true", async () => {
    const database = await createEmptyDatabase();
    const env = parseEnv();

    try {
      expect(
        await migrateOnBoot({
          env: { ...env, DATABASE_URL: database.url, DATABASE_POOL_SIZE: 1 },
          source: { MIGRATE_ON_BOOT: "true" },
        }),
      ).toBe(true);

      const client = createDatabaseClient({
        ...env,
        DATABASE_URL: database.url,
        DATABASE_POOL_SIZE: 1,
      });
      try {
        const [applied] = await client.sql<CountRow[]>`
          select count(*)::int as count from drizzle.__drizzle_migrations
        `;
        expect(applied?.count).toBe(await countCommittedMigrations());
      } finally {
        await client.close();
      }
    } finally {
      await database.drop();
    }
  });

  it("rejects an invalid MIGRATE_ON_BOOT value instead of guessing", () => {
    expect(() => isMigrateOnBootEnabled({ MIGRATE_ON_BOOT: "sometimes" })).toThrow(
      /MIGRATE_ON_BOOT must be 'true' or 'false'/,
    );
  });
});
