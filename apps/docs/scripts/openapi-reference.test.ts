import { readFile } from "node:fs/promises";
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import {
  generateReferencePages,
  parseOpenApi,
  schemaType,
  type GeneratedPage,
  type ParsedOpenApi,
} from "./openapi-reference.ts";

const repoRoot = path.resolve(import.meta.dirname, "../../..");
const specPath = path.join(repoRoot, "packages/api/src/rest/openapi.json");
const contentDir = path.join(repoRoot, "apps/docs/src/content/docs");

let parsed: ParsedOpenApi;
let pages: readonly GeneratedPage[];

beforeAll(async () => {
  parsed = parseOpenApi(await readFile(specPath, "utf8"));
  pages = generateReferencePages(parsed);
});

function operationsByTag() {
  return Object.entries(parsed.document.paths).flatMap(([route, methods]) =>
    Object.entries(methods).flatMap(([method, operation]) =>
      (operation.tags ?? [operation.operationId]).map((tag) => ({ tag, route, method, operation })),
    ),
  );
}

describe("the API reference", () => {
  it("has one page per tag, in the order of the snapshot", () => {
    expect(pages.map((page) => page.route)).toEqual([
      "api/clients",
      "api/projects",
      "api/tasks",
      "api/time-entries",
      "api/reports",
      "api/invoices",
      "api/meta",
    ]);
  });

  it("documents every operation with curl and TypeScript examples", () => {
    for (const { tag, route, method, operation } of operationsByTag()) {
      const page = pages.find((candidate) => candidate.tag === tag);
      expect(page, tag).toBeDefined();
      const markdown = page?.markdown ?? "";
      expect(markdown).toContain(`\`${method.toUpperCase()} /api/v1${route}\``);
      expect(markdown).toContain("With curl:");
      expect(markdown).toContain("With TypeScript:");
      expect(markdown).toContain(operation.summary ?? operation.operationId);
    }
  });

  it("renders required request fields and a request body example", () => {
    const clients = pages.find((page) => page.tag === "Clients")?.markdown ?? "";
    expect(clients).toContain('"name": "Acme"');
    expect(clients).toContain('"country": "IT"');
    expect(clients).toContain("- `name` (required)");
    expect(clients).toContain("- `includeArchived` (query, optional)");
  });

  it("commits pages generated from the current snapshot", async () => {
    for (const page of pages) {
      const committed = await readFile(path.join(contentDir, page.output), "utf8");
      expect(committed, page.output).toContain(`openapi-sha256: ${parsed.fingerprint}`);
      expect(committed, page.output).toContain(`title: ${JSON.stringify(page.tag)}`);
      const expectedOperations = operationsByTag().filter((entry) => entry.tag === page.tag);
      expect((committed.match(/```bash/gu) ?? []).length, page.output).toBe(
        expectedOperations.length,
      );
      expect((committed.match(/```ts/gu) ?? []).length, page.output).toBe(
        expectedOperations.length,
      );
    }
  });

  it("hashes the whole snapshot so any contract change needs a regeneration", () => {
    const changed = parseOpenApi(
      JSON.stringify({
        ...parsed.document,
        info: { ...parsed.document.info, version: "changed" },
      }),
    );
    expect(changed.fingerprint).not.toBe(parsed.fingerprint);
  });
});

describe("schema helpers", () => {
  it("describes enums, unions, arrays and formats", () => {
    expect(schemaType({ enum: ["a", "b"] })).toBe('"a" | "b"');
    expect(schemaType({ anyOf: [{ type: "string" }, { type: "null" }] })).toBe("string | null");
    expect(schemaType({ type: "array", items: { type: "string", format: "uuid" } })).toBe(
      "string (uuid)[]",
    );
    expect(schemaType({ type: "string", format: "date-time" })).toBe("string (date-time)");
    expect(schemaType(undefined)).toBe("unknown");
  });
});

describe("parsing", () => {
  it("rejects a snapshot without info and operation ids", () => {
    expect(() => parseOpenApi('{"paths":{}}')).toThrow(/info/u);
    expect(() =>
      parseOpenApi(
        '{"info":{"title":"a","version":"1","description":"b"},"paths":{"/x":{"get":{}}}}',
      ),
    ).toThrow(/operationId/u);
  });
});
