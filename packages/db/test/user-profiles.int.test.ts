import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { authTables } from "../src/auth.ts";
import { NotFoundError } from "../src/repositories/errors.ts";
import { UserProfiles } from "../src/repositories/users.ts";
import { createTestDatabase, type TestDatabase } from "./harness.ts";
import { createUser } from "./repository-fixtures.ts";

let database: TestDatabase;
let profiles: UserProfiles;

beforeAll(async () => {
  database = await createTestDatabase();
  profiles = new UserProfiles(database.db);
});

afterAll(async () => {
  await database.drop();
});

describe("UserProfiles", () => {
  it("reads a profile with the database defaults", async () => {
    const userId = await createUser(database);
    await expect(profiles.get(userId)).resolves.toMatchObject({
      id: userId,
      name: "Repository Test User",
      locale: "en",
      timeZone: "UTC",
    });
  });

  it("updates only the given fields of the given user", async () => {
    const userId = await createUser(database);
    const otherId = await createUser(database);

    const updated = await profiles.update(userId, { name: " Ada ", timeZone: "Europe/Rome" });
    expect(updated).toMatchObject({ name: "Ada", locale: "en", timeZone: "Europe/Rome" });
    await expect(profiles.update(userId, { locale: "it" })).resolves.toMatchObject({
      name: "Ada",
      locale: "it",
    });
    await expect(profiles.get(otherId)).resolves.toMatchObject({ name: "Repository Test User" });
  });

  it("rejects invalid values and unknown users", async () => {
    const userId = await createUser(database);
    await expect(profiles.update(userId, { name: "" })).rejects.toThrow();
    await expect(profiles.update(userId, { timeZone: "Mars/Olympus" })).rejects.toThrow();
    await expect(profiles.get("missing")).rejects.toBeInstanceOf(NotFoundError);
    await expect(profiles.update("missing", { name: "x" })).rejects.toBeInstanceOf(NotFoundError);
  });

  it("exports the Better Auth tables", () => {
    expect(Object.keys(authTables).sort()).toEqual([
      "accounts",
      "passkeys",
      "sessions",
      "users",
      "verifications",
    ]);
  });
});
