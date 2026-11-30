import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { VERSION_CONSTANTS, setVersion, syncVersions } from "./versions.ts";

const repoRoot = path.join(import.meta.dirname, "../../..");
const roots: string[] = [];

afterAll(() => {
  for (const root of roots) rmSync(root, { recursive: true, force: true });
});

function fixture(version: string, source: string): string {
  const root = mkdtempSync(path.join(tmpdir(), "fairhour-versions-"));
  roots.push(root);
  mkdirSync(path.join(root, "pkg/src"), { recursive: true });
  writeFileSync(path.join(root, "pkg/package.json"), JSON.stringify({ version }));
  writeFileSync(path.join(root, "pkg/src/version.ts"), source);
  return root;
}

const constant = {
  packageDir: "pkg",
  file: "src/version.ts",
  pattern: /(export const V = ")([^"]*)"/,
};

describe("setVersion", () => {
  it("replaces only the version", () => {
    expect(setVersion('// x\nexport const V = "0.1.0";\n', constant.pattern, "0.2.0")).toBe(
      '// x\nexport const V = "0.2.0";\n',
    );
  });

  it("throws when the constant is missing", () => {
    expect(() => setVersion("export const W = 1;", constant.pattern, "0.2.0")).toThrow(/not found/);
  });

  it("matches the template's meta version and nothing else", () => {
    const template = VERSION_CONSTANTS.find((c) => c.packageDir.endsWith("tax-pack-template"));
    const source = [
      "export const XX_PACK_META: PackMeta = deepFreeze({",
      '  id: "xx",',
      '  version: "0.1.0",',
      '  maintainers: [{ name: "a", version: "keep" }],',
      "});",
    ].join("\n");
    expect(setVersion(source, template?.pattern ?? /$^/, "1.2.3")).toContain('version: "1.2.3",');
    expect(setVersion(source, template?.pattern ?? /$^/, "1.2.3")).toContain('version: "keep"');
  });
});

describe("syncVersions", () => {
  it("writes the package.json version and reports the change", () => {
    const root = fixture("0.3.0", 'export const V = "0.1.0";\n');
    expect(syncVersions(root, [constant])).toEqual([
      { file: path.join("pkg", "src/version.ts"), from: "0.1.0", to: "0.3.0" },
    ]);
    expect(readFileSync(path.join(root, "pkg/src/version.ts"), "utf8")).toBe(
      'export const V = "0.3.0";\n',
    );
  });

  it("reports nothing when the versions already match", () => {
    expect(syncVersions(fixture("0.1.0", 'export const V = "0.1.0";\n'), [constant])).toEqual([]);
  });

  it("does not write in check mode", () => {
    const root = fixture("0.3.0", 'export const V = "0.1.0";\n');
    expect(syncVersions(root, [constant], false)).toHaveLength(1);
    expect(readFileSync(path.join(root, "pkg/src/version.ts"), "utf8")).toContain("0.1.0");
  });

  it("throws when package.json has no version", () => {
    const root = fixture("0.1.0", 'export const V = "0.1.0";\n');
    writeFileSync(path.join(root, "pkg/package.json"), "{}");
    expect(() => syncVersions(root, [constant])).toThrow(/no version/);
  });

  it("finds every constant of this repository, all in sync", () => {
    expect(syncVersions(repoRoot, VERSION_CONSTANTS, false)).toEqual([]);
  });
});
