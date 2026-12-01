import { spawn } from "node:child_process";
import { cp, mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const packageRoot = fileURLToPath(new URL("../", import.meta.url));

export const migrationsFolder = join(packageRoot, "migrations");

async function readTree(root: string, prefix = ""): Promise<Map<string, string>> {
  const files = new Map<string, string>();
  const entries = await readdir(root, { withFileTypes: true });

  for (const entry of entries) {
    const path = join(prefix, entry.name);
    if (entry.isDirectory()) {
      for (const [childPath, contents] of await readTree(join(root, entry.name), path)) {
        files.set(childPath, contents);
      }
    } else if (entry.isFile()) {
      files.set(path, await readFile(join(root, entry.name), "utf8"));
    }
  }

  return files;
}

function runGenerate(out: string): Promise<void> {
  const drizzleKit = join(packageRoot, "node_modules", ".bin", "drizzle-kit");

  return new Promise((resolvePromise, reject) => {
    const child = spawn(
      drizzleKit,
      ["generate", "--dialect", "postgresql", "--schema", "./src/schema/index.ts", "--out", out],
      { cwd: packageRoot, stdio: ["ignore", "pipe", "pipe"] },
    );
    let output = "";
    child.stdout.on("data", (chunk: Buffer) => {
      output += chunk.toString();
    });
    child.stderr.on("data", (chunk: Buffer) => {
      output += chunk.toString();
    });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) {
        resolvePromise();
      } else {
        reject(new Error(`drizzle-kit generate failed (exit ${code ?? "unknown"}):\n${output}`));
      }
    });
  });
}

/**
 * Files that `drizzle-kit generate` would add or change on top of the committed migrations.
 * An empty list means the schema and the committed migrations are in sync; CI fails otherwise.
 */
export async function findSchemaDrift(folder: string = migrationsFolder): Promise<string[]> {
  const temporaryRoot = await mkdtemp(join(tmpdir(), "fairhour-migration-drift-"));
  const candidate = join(temporaryRoot, "migrations");

  try {
    const before = await readTree(folder);
    await cp(folder, candidate, { recursive: true });
    await runGenerate(relative(packageRoot, candidate));

    const after = await readTree(candidate);
    const changed = new Set<string>();
    for (const [path, contents] of after) {
      if (before.get(path) !== contents) {
        changed.add(path);
      }
    }
    for (const path of before.keys()) {
      if (!after.has(path)) {
        changed.add(path);
      }
    }

    return [...changed].sort();
  } finally {
    await rm(temporaryRoot, { recursive: true, force: true });
  }
}

async function main(): Promise<void> {
  const drift = await findSchemaDrift();
  if (drift.length === 0) {
    process.stdout.write("Schema and committed migrations are in sync.\n");
    return;
  }

  process.stderr.write(
    "Schema drift detected: `drizzle-kit generate` would change the committed migrations.\n" +
      "Run `pnpm db:generate`, review the SQL and commit it before opening a pull request.\n\n",
  );
  for (const path of drift) {
    process.stderr.write(`- ${path}\n`);
  }
  process.exitCode = 1;
}

const entry = process.argv[1];
const isMain = entry !== undefined && import.meta.url === pathToFileURL(resolve(entry)).href;

if (isMain) {
  await main();
}
