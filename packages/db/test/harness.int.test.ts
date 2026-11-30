import { describe, expect, it } from "vitest";
import { createTestDatabase, type TestDatabase } from "./harness.ts";

interface DatabaseRow {
  database: string;
}

interface PresentRow {
  present: boolean;
}

interface CountRow {
  count: number;
}

describe("createTestDatabase", () => {
  it("gives parallel test files isolated, migrated databases", async () => {
    let first: TestDatabase | undefined;
    let second: TestDatabase | undefined;

    try {
      [first, second] = await Promise.all([createTestDatabase(), createTestDatabase()]);

      expect(first.name).not.toBe(second.name);

      const [firstDatabase] = await first.sql.unsafe<DatabaseRow[]>(
        "select current_database() as database",
      );
      expect(firstDatabase?.database).toBe(first.name);

      for (const database of [first, second]) {
        const [migrations] = await database.sql.unsafe<PresentRow[]>(
          "select to_regclass('drizzle.__drizzle_migrations') is not null as present",
        );
        expect(migrations?.present).toBe(true);

        const [applied] = await database.sql.unsafe<CountRow[]>(
          "select count(*)::int as count from drizzle.__drizzle_migrations",
        );
        expect(applied?.count).toBeGreaterThan(0);
      }

      await first.sql.unsafe("create table harness_self_test (id integer primary key)");

      const [inFirst] = await first.sql.unsafe<PresentRow[]>(
        "select to_regclass('public.harness_self_test') is not null as present",
      );
      const [inSecond] = await second.sql.unsafe<PresentRow[]>(
        "select to_regclass('public.harness_self_test') is not null as present",
      );
      expect(inFirst?.present).toBe(true);
      expect(inSecond?.present).toBe(false);
    } finally {
      await first?.drop();
      await second?.drop();
    }
  });
});
