import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { resetDemoData } from "../src/seed/demo/reset.ts";
import { createTestDatabase, type TestDatabase } from "./harness.ts";

let database: TestDatabase;

beforeAll(async () => {
  database = await createTestDatabase();
});

afterAll(async () => {
  await database.drop();
});

describe("resetDemoData", () => {
  it("refuses to run unless DEMO_MODE=true", async () => {
    await expect(resetDemoData(database.db, {})).rejects.toThrow(/DEMO_MODE=true/);
    await expect(resetDemoData(database.db, { DEMO_MODE: "false" })).rejects.toThrow(
      /DEMO_MODE=true/,
    );
  });

  it("removes visitor data and restores the deterministic demo dataset", async () => {
    const first = await resetDemoData(database.db, { DEMO_MODE: "true" });

    await database.sql`
      insert into users (id, name, email)
      values ('visitor-1', 'Visitor', 'visitor@example.com')
    `;
    await database.sql`
      insert into workspaces (name, slug)
      values ('Visitor workspace', 'visitor-workspace')
    `;
    await database.sql`
      update users set name = 'Changed' where email = 'giulia.bianchi@demo.fairhour.dev'
    `;

    const second = await resetDemoData(database.db, { DEMO_MODE: "true" });
    expect(second).toEqual(first);

    const [counts] = await database.sql<{ users: number; workspaces: number; visitors: number }[]>`
      select
        (select count(*)::int from users) as users,
        (select count(*)::int from workspaces) as workspaces,
        (select count(*)::int from users where id = 'visitor-1') as visitors
    `;
    expect(counts).toEqual({ users: 3, workspaces: 3, visitors: 0 });

    const [giulia] = await database.sql<{ name: string }[]>`
      select name from users where email = 'giulia.bianchi@demo.fairhour.dev'
    `;
    expect(giulia?.name).toBe("Giulia Bianchi");
  });
});
