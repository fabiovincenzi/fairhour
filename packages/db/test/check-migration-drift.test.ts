import { cp, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { findSchemaDrift, migrationsFolder } from "../scripts/check-migration-drift.ts";

async function copyMigrations(): Promise<string> {
  const root = await mkdtemp(join(tmpdir(), "fairhour-migration-drift-"));
  const folder = join(root, "migrations");
  await cp(migrationsFolder, folder, { recursive: true });
  return root;
}

async function latestSnapshotPath(folder: string): Promise<string> {
  const metaFolder = join(folder, "meta");
  const snapshots = (await readdir(metaFolder))
    .filter((file) => file.endsWith("_snapshot.json"))
    .sort();
  const latest = snapshots.at(-1);
  if (latest === undefined) {
    throw new Error("No snapshot found");
  }
  return join(metaFolder, latest);
}

describe("findSchemaDrift", () => {
  it("reports no drift for the committed schema and migrations", { timeout: 60_000 }, async () => {
    await expect(findSchemaDrift()).resolves.toEqual([]);
  });

  it(
    "reports the SQL needed when the migrations are missing a table",
    { timeout: 60_000 },
    async () => {
      const root = await copyMigrations();

      try {
        const folder = join(root, "migrations");
        const snapshotPath = await latestSnapshotPath(folder);
        const snapshot = JSON.parse(await readFile(snapshotPath, "utf8")) as {
          tables: Record<string, unknown>;
        };
        delete snapshot.tables["public.clients"];
        await writeFile(snapshotPath, JSON.stringify(snapshot));

        const drift = await findSchemaDrift(folder);
        expect(drift.some((path) => path.endsWith(".sql"))).toBe(true);
      } finally {
        await rm(root, { recursive: true, force: true });
      }
    },
  );
});
