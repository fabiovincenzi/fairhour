import { readFileSync } from "node:fs";
import path from "node:path";
import { parse } from "yaml";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { readEnvExample } from "./turbo-json.ts";

const repoRoot = path.resolve(import.meta.dirname, "../../..");

const serviceSchema = z.looseObject({
  image: z.string().optional(),
  environment: z.record(z.string(), z.string()).optional(),
  env_file: z.array(z.union([z.string(), z.looseObject({ path: z.string() })])).optional(),
  volumes: z.array(z.string()).optional(),
  healthcheck: z.looseObject({ test: z.union([z.string(), z.array(z.string())]) }),
  depends_on: z.record(z.string(), z.looseObject({ condition: z.string().optional() })).optional(),
  read_only: z.boolean().optional(),
});

const composeSchema = z.looseObject({
  name: z.string(),
  services: z.record(z.string(), serviceSchema),
  volumes: z.record(z.string(), z.unknown()),
});

/** The production compose file, parsed and checked against the fields this test relies on. */
function readProductionCompose() {
  const text = readFileSync(path.join(repoRoot, "docker-compose.prod.yml"), "utf8");
  return composeSchema.parse(parse(text));
}

const environmentReference = readFileSync(
  path.join(repoRoot, "docs/self-hosting/environment.md"),
  "utf8",
);

/** The variable names of the document's tables, in order of appearance. */
function documentedVariables(): string[] {
  return [...environmentReference.matchAll(/^\|\s*`([A-Z][A-Z0-9_]*)`\s*\|/gm)].map(
    (match) => match[1] ?? "",
  );
}

/** The cells of the table row that documents a variable. */
function rowFor(variable: string): string[] | undefined {
  const row = environmentReference
    .split("\n")
    .find((line) => new RegExp(`^\\|\\s*\`${variable}\`\\s*\\|`).test(line));
  return row === undefined ? undefined : row.split("|").slice(1, -1);
}

describe("docker-compose.prod.yml", () => {
  const compose = readProductionCompose();

  it("runs the app and PostgreSQL 16 with a named data volume", () => {
    expect(Object.keys(compose.services).sort()).toEqual(["app", "postgres"]);
    expect(compose.services.postgres?.image).toBe("postgres:16-alpine");
    expect(compose.services.postgres?.volumes).toContain("postgres-data:/var/lib/postgresql/data");
    expect(compose.volumes).toHaveProperty("postgres-data");
  });

  it("waits for a healthy database and exposes health checks for both services", () => {
    expect(compose.services.app?.depends_on?.postgres?.condition).toBe("service_healthy");
    expect(compose.services.app?.healthcheck.test).toBeDefined();
    expect(compose.services.postgres?.healthcheck.test).toBeDefined();
  });

  it("reads the environment file and connects the app to the postgres service", () => {
    expect(compose.services.app?.env_file).toContain(".env");
    expect(compose.services.app?.environment?.NODE_ENV).toBe("production");
    expect(compose.services.app?.environment?.DATABASE_URL).toContain("@postgres:5432/");
    expect(compose.services.app?.environment?.MIGRATE_ON_BOOT).toBeDefined();
  });

  it("hardens the app container with a read-only root filesystem", () => {
    expect(compose.services.app?.read_only).toBe(true);
  });
});

describe("the environment reference", () => {
  const document = documentedVariables();

  it("documents every variable of .env.example, with a default and an example", () => {
    const env = readEnvExample();
    for (const variable of [...env.variables, ...env.optional]) {
      expect(document, variable).toContain(variable);
      const cells = rowFor(variable);
      expect(cells?.[1]?.trim(), `${variable} default`).not.toBe("");
      expect(cells?.[2]?.trim(), `${variable} example`).not.toBe("");
    }
  });

  it("documents the compose and runtime variables", () => {
    for (const variable of [
      "FAIRHOUR_IMAGE",
      "APP_PORT",
      "POSTGRES_USER",
      "POSTGRES_PASSWORD",
      "POSTGRES_DB",
      "NODE_ENV",
      "PORT",
      "HOSTNAME",
      "DATABASE_POOL_SIZE",
    ]) {
      expect(document, variable).toContain(variable);
    }
  });

  it("documents the migrate-on-boot option used by the compose file", () => {
    expect(document).toContain("MIGRATE_ON_BOOT");
    expect(rowFor("MIGRATE_ON_BOOT")?.[2]?.trim()).toBe("`true`");
  });
});
