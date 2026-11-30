import { describe, expect, it } from "vitest";
import { envSchema, parseEnv } from "./env.ts";

const databaseUrl = "postgres://fairhour:fairhour@localhost:5432/fairhour_test";

describe("database environment", () => {
  it("parses the required URL and defaults the pool size", () => {
    expect(parseEnv({ DATABASE_URL: databaseUrl })).toEqual({
      DATABASE_URL: databaseUrl,
      DATABASE_POOL_SIZE: 10,
    });
  });

  it("accepts the optional test database URL and a coerced pool size", () => {
    const env = parseEnv({
      DATABASE_URL: databaseUrl,
      TEST_DATABASE_URL: "postgresql://fairhour:fairhour@localhost:5432/other",
      DATABASE_POOL_SIZE: "25",
    });
    expect(env).toEqual({
      DATABASE_URL: databaseUrl,
      TEST_DATABASE_URL: "postgresql://fairhour:fairhour@localhost:5432/other",
      DATABASE_POOL_SIZE: 25,
    });
  });

  it("rejects a missing or non-PostgreSQL database URL", () => {
    expect(envSchema.safeParse({}).success).toBe(false);
    expect(envSchema.safeParse({ DATABASE_URL: "mysql://localhost/db" }).success).toBe(false);
    expect(envSchema.safeParse({ DATABASE_URL: "not-a-url" }).success).toBe(false);
  });

  it.each(["0", "-1", "1.5", "101", "many"])("rejects the pool size %s", (value) => {
    const result = envSchema.safeParse({ DATABASE_URL: databaseUrl, DATABASE_POOL_SIZE: value });
    expect(result.success).toBe(false);
  });

  it("names the invalid fields without repeating secret values", () => {
    expect(() => parseEnv({ DATABASE_URL: "secret://do-not-print-this" })).toThrow(
      /Invalid database environment: DATABASE_URL/,
    );
    expect(() => parseEnv({ DATABASE_URL: "secret://do-not-print-this" })).not.toThrow(
      /do-not-print-this/,
    );
  });

  it("labels issues that have no field path", () => {
    expect(() => parseEnv(null as unknown as NodeJS.ProcessEnv)).toThrow(/\(root\)/);
  });
});
