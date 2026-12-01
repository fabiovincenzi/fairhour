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

// Spawning `drizzle-kit generate` is slow when the whole workspace runs its tests in parallel,
// so give these tests more than Vitest's default 5s instead of letting them flake on CI.
const generateTimeout = 30_000;

describe("findSchemaDrift", () => {
  it(
    "reports no drift for the committed schema and migrations",
    async () => {
      await expect(findSchemaDrift()).resolves.toEqual([]);
    },
    generateTimeout,
  );

  it(
    "reports the SQL needed when the migrations are missing a table",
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
    generateTimeout,
  );
});
