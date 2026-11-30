import { describe, expect, it } from "vitest";
import { createDatabaseClient } from "./client.ts";
import { parseEnv } from "./env.ts";

describe("createDatabaseClient", () => {
  it("builds a lazy Drizzle client with an explicit close", async () => {
    const env = parseEnv({
      DATABASE_URL: "postgres://fairhour:fairhour@127.0.0.1:1/fairhour_test",
      DATABASE_POOL_SIZE: "3",
    });
    const client = createDatabaseClient(env);

    expect(typeof client.db.select).toBe("function");
    expect(typeof client.sql.unsafe).toBe("function");
    await expect(client.close()).resolves.toBeUndefined();
  });
});
