/**
 * Git merge driver for the JSON message catalogs (see ../json-merge.ts). The "AI fix" workflow
 * registers it for the catalogs in `.git/info/attributes`, so it only runs in that workflow:
 *
 *   git config merge.json-keys.driver "node <path>/merge-json.ts %O %A %B"
 *
 * Git passes the base (%O), ours (%A, also where the result goes) and theirs (%B). On a real
 * conflict the file gets the usual conflict markers and the driver exits non-zero, so git reports
 * it as unmerged and the AI (or a person) resolves it as before.
 */
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { mergeJsonText } from "../json-merge.ts";

const [basePath, oursPath, theirsPath] = process.argv.slice(2);
if (basePath === undefined || oursPath === undefined || theirsPath === undefined) {
  console.error("Usage: merge-json.ts <base> <ours> <theirs>");
  process.exit(2);
}

const result = mergeJsonText(
  readFileSync(basePath, "utf8"),
  readFileSync(oursPath, "utf8"),
  readFileSync(theirsPath, "utf8"),
);
if (result.ok) {
  writeFileSync(oursPath, result.text);
  process.exit(0);
}

console.error(`JSON merge conflict in ${oursPath}: ${result.conflicts.join(", ")}`);
try {
  // Leave the usual line-based conflict markers for whoever resolves the conflict.
  execFileSync("git", [
    "merge-file",
    "-L",
    "ours",
    "-L",
    "base",
    "-L",
    "theirs",
    oursPath,
    basePath,
    theirsPath,
  ]);
} catch {
  // git merge-file exits with the number of conflicts: expected here.
}
process.exit(1);
