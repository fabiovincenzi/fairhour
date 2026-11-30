import path from "node:path";
import { syncVersions } from "../versions.ts";

// Usage: node sync-versions.ts [--check]
// Aligns the engine and pack version constants with their package.json versions. Runs after
// `changeset version` (root `release:version`); `--check` only reports and exits 1 on drift.
const check = process.argv.includes("--check");
const repoRoot = path.join(import.meta.dirname, "../../../..");
const changes = syncVersions(repoRoot, undefined, !check);

for (const change of changes) {
  process.stdout.write(`${change.file}: ${change.from} -> ${change.to}\n`);
}
if (changes.length === 0) process.stdout.write("Version constants match package.json.\n");
process.exit(check && changes.length > 0 ? 1 : 0);
