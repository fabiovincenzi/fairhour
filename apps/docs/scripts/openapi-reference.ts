/**
 * Renders the committed OpenAPI 3.1 snapshot of the public REST API into the API reference pages
 * of the docs site. The snapshot (`packages/api/src/rest/openapi.json`) is generated and tested by
 * `@fairhour/api`, so the site and the server describe the same contract.
 *
 * Run it after the snapshot changes: `node scripts/openapi-reference.ts`. The pages are committed,
 * and `openapi-reference.test.ts` fails when they no longer match the snapshot.
 */
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { slugify } from "./lib/sync.ts";

/** The base URL used in the examples; readers replace it with their own instance. */
const EXAMPLE_ORIGIN = "https://fairhour.example";
const EXAMPLE_ID = "11111111-1111-4111-8111-111111111111";
const EXAMPLE_TIME = "2026-01-15T09:00:00Z";
const EXAMPLE_DATE = "2026-01-15";

type JsonObject = Record<string, unknown>;

/** The part of a JSON Schema the reference renders. */
export interface Schema {
  readonly type?: string | readonly string[];
  readonly format?: string;
  readonly enum?: readonly unknown[];
  readonly const?: unknown;
  readonly default?: unknown;
  readonly properties?: Readonly<Record<string, Schema>>;
  readonly required?: readonly string[];
  readonly items?: Schema;
  readonly anyOf?: readonly Schema[];
  readonly oneOf?: readonly Schema[];
  readonly $ref?: string;
  readonly minimum?: number;
  readonly maximum?: number;
}

export interface OpenApiParameter {
  readonly name: string;
  readonly in: string;
  readonly required?: boolean;
  readonly description?: string;
  readonly schema?: Schema;
}

export interface OpenApiOperation {
  readonly operationId: string;
  readonly summary?: string;
  readonly tags?: readonly string[];
  readonly security?: readonly unknown[];
  readonly parameters?: readonly OpenApiParameter[];
  readonly requestBody?: {
    readonly required?: boolean;
    readonly content?: Readonly<Record<string, { readonly schema?: Schema }>>;
  };
  readonly responses?: Readonly<Record<string, { readonly description?: string }>>;
}

export interface OpenApiTag {
  readonly name: string;
  readonly description?: string;
}

export interface OpenApiDocument {
  readonly info: {
    readonly title: string;
    readonly version: string;
    readonly description: string;
  };
  readonly tags: readonly OpenApiTag[];
  readonly paths: Readonly<Record<string, Readonly<Record<string, OpenApiOperation>>>>;
}

/** A parsed snapshot and a content hash that ties the generated pages to it. */
export interface ParsedOpenApi {
  readonly document: OpenApiDocument;
  readonly fingerprint: string;
}

export interface GeneratedPage {
  /** Path relative to `apps/docs/src/content/docs`, for example `api/clients.md`. */
  readonly output: string;
  /** Route on the site without slashes, for example `api/clients`. */
  readonly route: string;
  /** Tag the page documents. */
  readonly tag: string;
  readonly markdown: string;
}

function isObject(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asObject(value: unknown, label: string): JsonObject {
  if (!isObject(value)) throw new Error(`${label} must be an object`);
  return value;
}

function asString(value: unknown, label: string): string {
  if (typeof value !== "string") throw new Error(`${label} must be a string`);
  return value;
}

function parseRequestBody(value: unknown): OpenApiOperation["requestBody"] | undefined {
  if (!isObject(value)) return undefined;
  const contentValue = isObject(value.content) ? value.content : undefined;
  const content: Record<string, { schema?: Schema }> = {};
  for (const [mediaType, media] of Object.entries(contentValue ?? {})) {
    if (!isObject(media)) continue;
    content[mediaType] = isObject(media.schema) ? { schema: media.schema } : {};
  }
  return {
    ...(typeof value.required === "boolean" ? { required: value.required } : {}),
    ...(contentValue === undefined ? {} : { content }),
  };
}

function parseResponses(value: unknown): OpenApiOperation["responses"] | undefined {
  if (!isObject(value)) return undefined;
  const responses: Record<string, { description?: string }> = {};
  for (const [status, response] of Object.entries(value)) {
    if (!isObject(response)) continue;
    responses[status] =
      typeof response.description === "string" ? { description: response.description } : {};
  }
  return responses;
}

function parseOperation(value: unknown, label: string): OpenApiOperation {
  const operation = asObject(value, label);
  const requestBody = parseRequestBody(operation.requestBody);
  const responses = parseResponses(operation.responses);
  return {
    operationId: asString(operation.operationId, `${label}.operationId`),
    ...(typeof operation.summary === "string" ? { summary: operation.summary } : {}),
    ...(Array.isArray(operation.tags)
      ? { tags: operation.tags.filter((tag): tag is string => typeof tag === "string") }
      : {}),
    ...(Array.isArray(operation.security) ? { security: operation.security } : {}),
    ...(Array.isArray(operation.parameters)
      ? { parameters: operation.parameters as readonly OpenApiParameter[] }
      : {}),
    ...(requestBody === undefined ? {} : { requestBody }),
    ...(responses === undefined ? {} : { responses }),
  };
}

/** Validate the parts of the snapshot the reference uses and keep its content hash. */
export function parseOpenApi(text: string): ParsedOpenApi {
  const value: unknown = JSON.parse(text);
  const root = asObject(value, "OpenAPI document");
  const info = asObject(root.info, "info");
  const pathsValue = asObject(root.paths, "paths");
  const paths: Record<string, Record<string, OpenApiOperation>> = {};
  for (const [route, methodsValue] of Object.entries(pathsValue)) {
    const methods = asObject(methodsValue, `paths.${route}`);
    const operations: Record<string, OpenApiOperation> = {};
    for (const [method, operation] of Object.entries(methods)) {
      operations[method] = parseOperation(operation, `paths.${route}.${method}`);
    }
    paths[route] = operations;
  }

  const tags: OpenApiTag[] = Array.isArray(root.tags)
    ? root.tags.map((tagValue) => {
        const tag = asObject(tagValue, "tags[]");
        return {
          name: asString(tag.name, "tags[].name"),
          ...(typeof tag.description === "string" ? { description: tag.description } : {}),
        };
      })
    : [];

  return {
    document: {
      info: {
        title: asString(info.title, "info.title"),
        version: asString(info.version, "info.version"),
        description: asString(info.description, "info.description"),
      },
      tags,
      paths,
    },
    fingerprint: createHash("sha256").update(JSON.stringify(value)).digest("hex"),
  };
}

function declaredTypes(schema: Schema): readonly string[] {
  return typeof schema.type === "string" ? [schema.type] : (schema.type ?? []);
}

function includesNull(schema: Schema): boolean {
  if (schema.type === "null") return true;
  if (Array.isArray(schema.type) && schema.type.includes("null")) return true;
  return [...(schema.anyOf ?? []), ...(schema.oneOf ?? [])].some(includesNull);
}

/** A compact human-readable type, for the field lists of the reference. */
export function schemaType(schema: Schema | undefined, depth = 0): string {
  if (schema === undefined) return "unknown";
  if (schema.$ref !== undefined) return schema.$ref.split("/").at(-1) ?? "object";
  if (schema.const !== undefined) return JSON.stringify(schema.const);
  if (schema.enum !== undefined)
    return schema.enum.map((value) => JSON.stringify(value)).join(" | ");
  const union = schema.anyOf ?? schema.oneOf;
  if (union !== undefined && depth < 8) {
    return [...new Set(union.map((branch) => schemaType(branch, depth + 1)))].join(" | ");
  }
  const declared = declaredTypes(schema);
  if (declared.length > 1) return declared.join(" | ");
  const type = declared[0];
  if (type === "array") return `${schemaType(schema.items, depth + 1)}[]`;
  if (type === undefined) return schema.properties === undefined ? "unknown" : "object";
  return schema.format === undefined ? type : `${type} (${schema.format})`;
}

function exampleString(schema: Schema, name: string): string {
  const field = name.toLowerCase();
  if (field === "start" || field === "startedat") return EXAMPLE_TIME;
  if (field === "end" || field === "endedat") return "2026-01-15T10:00:00Z";
  if (field === "issuedate") return EXAMPLE_DATE;
  if (schema.format === "uuid") return EXAMPLE_ID;
  if (schema.format === "date-time") return EXAMPLE_TIME;
  if (schema.format === "date") return EXAMPLE_DATE;
  if (field === "country") return "IT";
  if (field === "currency") return "EUR";
  if (field === "timezone") return "Europe/Rome";
  if (field === "packid") return "it-forfettario";
  if (field === "email") return "billing@acme.example";
  if (field === "name") return "Acme";
  if (field === "legalname") return "Acme S.r.l.";
  if (field === "description") return "Design work";
  if (field === "url") return "https://example.com/webhooks";
  if (field === "vatid") return "01234567890";
  if (field === "taxcode") return "RSSMRA80A01H501U";
  if (field === "sdicode") return "0000000";
  if (field === "pec") return "acme@pec.example";
  if (field === "phone") return "+39 06 1234567";
  if (field === "addressline1") return "Via Roma 1";
  if (field === "postalcode") return "00100";
  if (field === "city") return "Rome";
  if (field === "province") return "RM";
  if (field === "amount" || field === "unitprice" || field === "rate") return "100.00";
  if (field === "quantity") return "1.00";
  if (field === "hoursperday") return "8";
  if (field === "halfdaymaxhours") return "4";
  if (field === "durationseconds" || field === "estimateseconds" || field === "seconds") {
    return "3600";
  }
  if (field === "id" || field.endsWith("id")) return EXAMPLE_ID;
  return "string";
}

/** A small valid value for a schema, used for the curl and TypeScript examples. */
export function exampleFor(schema: Schema | undefined, name: string, depth = 0): unknown {
  if (schema === undefined) return null;
  if (schema.const !== undefined) return schema.const;
  if (schema.default !== undefined) return schema.default;
  if (schema.enum !== undefined) {
    if (name.toLowerCase() === "source" && schema.enum.includes("api")) return "api";
    return schema.enum[0] ?? null;
  }

  const union = schema.anyOf ?? schema.oneOf;
  if (union !== undefined && depth < 8) {
    const branch = union.find((candidate) => !includesNull(candidate)) ?? union[0];
    return exampleFor(branch, name, depth + 1);
  }

  const declared = declaredTypes(schema);
  const type = declared.find((value) => value !== "null") ?? declared[0];
  if (type === "null") return null;

  if (type === "object" || schema.properties !== undefined) {
    const required = new Set(schema.required ?? []);
    const value: Record<string, unknown> = {};
    for (const [key, property] of Object.entries(schema.properties ?? {})) {
      if (required.has(key)) value[key] = exampleFor(property, key, depth + 1);
    }
    return value;
  }

  if (type === "array") {
    return schema.items === undefined ? [] : [exampleFor(schema.items, name, depth + 1)];
  }
  if (type === "boolean") return false;
  if (type === "integer" || type === "number") {
    return typeof schema.minimum === "number" && schema.minimum > 0 ? Math.ceil(schema.minimum) : 0;
  }
  return exampleString(schema, name);
}

/** A request body example: a PATCH shows one field to change, other methods every top-level field. */
function requestExample(schema: Schema, method: string): unknown {
  const properties = Object.entries(schema.properties ?? {});
  if (method.toUpperCase() === "PATCH") {
    const entry = properties.find(([name]) => name === "name") ?? properties[0];
    return entry === undefined ? {} : { [entry[0]]: exampleFor(entry[1], entry[0]) };
  }
  if (properties.length === 0) return exampleFor(schema, "body");
  return Object.fromEntries(
    properties.map(([name, property]) => [name, exampleFor(property, name)]),
  );
}

function requestSchema(operation: OpenApiOperation): Schema | undefined {
  return operation.requestBody?.content?.["application/json"]?.schema;
}

function bodyFileName(route: string): string {
  const first = route.split("/").find((segment) => segment !== "") ?? "body";
  if (first === "time-entries") return "time-entry.json";
  if (first === "reports") return "report.json";
  if (first === "invoices") return "invoice.json";
  return `${first.replace(/s$/u, "")}.json`;
}

function examplePath(route: string): string {
  return route.replace(/\{[^}]+\}/gu, EXAMPLE_ID);
}

function exampleQuery(operation: OpenApiOperation): string {
  const hasLimit = (operation.parameters ?? []).some(
    (parameter) => parameter.in === "query" && parameter.name === "limit",
  );
  return hasLimit ? "?limit=50" : "";
}

function tsLiteral(value: unknown, indent = 0): string {
  if (value === null) return "null";
  if (typeof value === "string") return JSON.stringify(value);
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  if (Array.isArray(value)) {
    if (value.length === 0) return "[]";
    const items = value
      .map((item) => `${" ".repeat(indent + 2)}${tsLiteral(item, indent + 2)}`)
      .join(",\n");
    return `[\n${items},\n${" ".repeat(indent)}]`;
  }
  if (isObject(value)) {
    const entries = Object.entries(value);
    if (entries.length === 0) return "{}";
    const properties = entries
      .map(([key, item]) => {
        const name = /^[A-Za-z_$][A-Za-z0-9_$]*$/u.test(key) ? key : JSON.stringify(key);
        return `${" ".repeat(indent + 2)}${name}: ${tsLiteral(item, indent + 2)}`;
      })
      .join(",\n");
    return `{\n${properties},\n${" ".repeat(indent)}}`;
  }
  return "null";
}

interface CodeExamples {
  readonly curl: string;
  readonly typescript: string;
  readonly body: unknown;
  readonly hasBody: boolean;
}

function codeExamples(operation: OpenApiOperation, route: string, method: string): CodeExamples {
  const schema = requestSchema(operation);
  const body = schema === undefined ? undefined : requestExample(schema, method);
  const hasBody = schema !== undefined && body !== undefined;
  const requiresAuth = operation.security?.length !== 0;
  const url = `${EXAMPLE_ORIGIN}/api/v1${examplePath(route)}${exampleQuery(operation)}`;
  const file = bodyFileName(route);

  const curlParts = [
    `curl --request ${method.toUpperCase()}`,
    `--url "${url}"`,
    ...(requiresAuth ? ['--header "Authorization: Bearer $FAIRHOUR_TOKEN"'] : []),
  ];
  if (hasBody) {
    curlParts.push('--header "Content-Type: application/json"', `--data @${file}`);
  }
  const curl = curlParts.map((part, index) => (index === 0 ? part : `  ${part}`)).join(" \\\n");

  const lines: string[] = [];
  if (requiresAuth) lines.push("const token = process.env.FAIRHOUR_TOKEN;");
  lines.push(`const baseUrl = "${EXAMPLE_ORIGIN}";`, "");
  if (hasBody) {
    lines.push(`const body = ${tsLiteral(body)};`, "");
  }
  lines.push(
    `const response = await fetch(\`\${baseUrl}/api/v1${examplePath(route)}${exampleQuery(operation)}\`, {`,
  );
  lines.push(`  method: "${method.toUpperCase()}",`);
  if (requiresAuth || hasBody) {
    lines.push("  headers: {");
    if (requiresAuth) lines.push("    authorization: `Bearer ${token}`,");
    if (hasBody) lines.push('    "content-type": "application/json",');
    lines.push("  },");
  }
  if (hasBody) lines.push("  body: JSON.stringify(body),");
  lines.push("});");
  const deletes = operation.responses?.["204"] !== undefined;
  if (deletes) {
    lines.push("if (response.status !== 204) {");
    lines.push(
      "  throw new Error(`Fairhour answered ${response.status}: ${await response.text()}`);",
    );
    lines.push("}");
  } else {
    lines.push("if (!response.ok) {");
    lines.push(
      "  throw new Error(`Fairhour answered ${response.status}: ${await response.text()}`);",
    );
    lines.push("}");
    lines.push("const result = (await response.json()) as unknown;");
    lines.push("console.log(result);");
  }

  return { curl, typescript: lines.join("\n"), body, hasBody };
}

function renderPage(
  tag: OpenApiTag,
  operations: readonly {
    readonly method: string;
    readonly route: string;
    readonly operation: OpenApiOperation;
  }[],
  order: number,
  fingerprint: string,
): string {
  const lines: string[] = [
    "---",
    `title: ${JSON.stringify(tag.name)}`,
    `description: ${JSON.stringify(`${tag.name} endpoints of the Fairhour public REST API.`)}`,
    "sidebar:",
    `  order: ${String(order)}`,
    "---",
    "",
    `<!-- Generated from packages/api/src/rest/openapi.json by scripts/openapi-reference.ts. Do not edit. -->`,
    `<!-- openapi-sha256: ${fingerprint} -->`,
    "",
    `The **${tag.name}** endpoints of the public REST API. Paths are relative to`,
    "`https://fairhour.example/api/v1`. Most requests need a token: see",
    "[Authentication](/fairhour/api/authentication/) for the header and the error responses.",
  ];

  for (const { method, route, operation } of operations) {
    lines.push("", `## ${operation.summary ?? operation.operationId}`, "");
    lines.push(`\`${method.toUpperCase()} /api/v1${route}\``);

    const parameters = operation.parameters ?? [];
    if (parameters.length > 0) {
      lines.push("", "Parameters:");
      for (const parameter of parameters) {
        const requirement = parameter.required === true ? "required" : "optional";
        lines.push(
          `- \`${parameter.name}\` (${parameter.in}, ${requirement}): ${schemaType(parameter.schema)}`,
        );
      }
    }

    const schema = requestSchema(operation);
    const examples = codeExamples(operation, route, method);
    if (schema !== undefined) {
      const required = new Set(schema.required ?? []);
      lines.push("", "Request body (`application/json`):");
      const properties = Object.entries(schema.properties ?? {});
      if (properties.length === 0) {
        lines.push("- A JSON object.");
      } else {
        for (const [name, property] of properties) {
          const requirement = required.has(name) ? "required" : "optional";
          lines.push(`- \`${name}\` (${requirement}): ${schemaType(property)}`);
        }
      }
      lines.push("", `Example \`${bodyFileName(route)}\`:`);
      lines.push("", "```json", JSON.stringify(examples.body, null, 2), "```");
    }

    const responses = Object.entries(operation.responses ?? {});
    if (responses.length > 0) {
      lines.push("", "Responses:");
      for (const [status, response] of responses) {
        lines.push(`- \`${status}\`: ${response.description ?? "Response"}`);
      }
    }

    lines.push("", "With curl:", "", "```bash", examples.curl, "```");
    lines.push("", "With TypeScript:", "", "```ts", examples.typescript, "```");
  }

  return `${lines.join("\n")}\n`;
}

/** Render one page per OpenAPI tag, in the order the snapshot declares them. */
export function generateReferencePages({
  document,
  fingerprint,
}: ParsedOpenApi): readonly GeneratedPage[] {
  const tags =
    document.tags.length > 0
      ? document.tags
      : [
          ...new Set(
            Object.values(document.paths).flatMap((operations) =>
              Object.values(operations).flatMap((operation) => operation.tags ?? []),
            ),
          ),
        ].map((name) => ({ name }));

  return tags.map((tag, index) => {
    const operations = Object.entries(document.paths).flatMap(([route, methods]) =>
      Object.entries(methods)
        .filter(([, operation]) => (operation.tags ?? []).includes(tag.name))
        .map(([method, operation]) => ({ method, route, operation })),
    );
    const slug = slugify(tag.name);
    return {
      output: `api/${slug}.md`,
      route: `api/${slug}`,
      tag: tag.name,
      markdown: renderPage(tag, operations, index + 4, fingerprint),
    };
  });
}

const invokedDirectly =
  process.argv[1] !== undefined && path.resolve(process.argv[1]) === import.meta.filename;

if (invokedDirectly) {
  const docsRoot = path.resolve(import.meta.dirname, "..");
  const repoRoot = path.resolve(docsRoot, "../..");
  const specPath = path.join(repoRoot, "packages/api/src/rest/openapi.json");
  const contentDir = path.join(docsRoot, "src/content/docs");
  const pages = generateReferencePages(parseOpenApi(await readFile(specPath, "utf8")));
  for (const page of pages) {
    const destination = path.join(contentDir, page.output);
    await mkdir(path.dirname(destination), { recursive: true });
    await writeFile(destination, page.markdown);
  }
  console.log(
    `Wrote ${String(pages.length)} API reference pages from ${path.relative(repoRoot, specPath)}.`,
  );
}
