import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

/**
 * A version constant in source code that must equal its package's `package.json` version.
 * Engines and packs record their version in every computation, and their tests compare the
 * constant with package.json, so `changeset version` must update both together.
 */
export interface VersionConstant {
  /** Package directory, relative to the repository root. */
  readonly packageDir: string;
  /** Source file holding the constant, relative to the package directory. */
  readonly file: string;
  /** Matches the constant; group 1 is the text before the version, group 2 the version. */
  readonly pattern: RegExp;
}

export const VERSION_CONSTANTS: readonly VersionConstant[] = [
  {
    packageDir: "packages/tax-core",
    file: "src/version.ts",
    pattern: /(export const ENGINE_VERSION = ")([^"]*)"/,
  },
  {
    packageDir: "packages/tax-pack-generic",
    file: "src/version.ts",
    pattern: /(export const PACK_VERSION = ")([^"]*)"/,
  },
  {
    packageDir: "packages/tax-pack-it",
    file: "src/index.ts",
    pattern: /(export const IT_PACK_VERSION = ")([^"]*)"/,
  },
  {
    packageDir: "packages/tax-pack-template",
    file: "src/index.ts",
    pattern: /(export const XX_PACK_META: PackMeta = deepFreeze\(\{[^}]*?\n {2}version: ")([^"]*)"/,
  },
];

/** Returns `source` with the constant set to `version`; throws when the constant is missing. */
export function setVersion(source: string, pattern: RegExp, version: string): string {
  if (!pattern.test(source)) throw new Error(`version constant not found (${pattern.source})`);
  return source.replace(pattern, (_match, before: string) => `${before}${version}"`);
}

export interface SyncChange {
  readonly file: string;
  readonly from: string;
  readonly to: string;
}

/** Aligns every constant with its package.json version; returns what changed. */
export function syncVersions(
  repoRoot: string,
  constants: readonly VersionConstant[] = VERSION_CONSTANTS,
  write = true,
): SyncChange[] {
  const changes: SyncChange[] = [];
  for (const constant of constants) {
    const packageDir = path.join(repoRoot, constant.packageDir);
    const manifest = JSON.parse(readFileSync(path.join(packageDir, "package.json"), "utf8")) as {
      version?: unknown;
    };
    if (typeof manifest.version !== "string") {
      throw new Error(`${constant.packageDir}/package.json has no version`);
    }
    const file = path.join(packageDir, constant.file);
    const source = readFileSync(file, "utf8");
    const from = constant.pattern.exec(source)?.[2];
    const updated = setVersion(source, constant.pattern, manifest.version);
    if (updated !== source) {
      if (write) writeFileSync(file, updated);
      changes.push({
        file: path.join(constant.packageDir, constant.file),
        from: from ?? "",
        to: manifest.version,
      });
    }
  }
  return changes;
}
