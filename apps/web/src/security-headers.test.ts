import type * as fs from "node:fs";
import { fileURLToPath } from "node:url";

import { afterEach, describe, expect, it, vi } from "vitest";

// next.config reads NODE_ENV when it is imported, and Vitest keeps a NODE_ENV already set in the
// shell: every test imports it under an explicit NODE_ENV, and never loads a real .env.
const loadConfig = async (nodeEnv: string, rootEnvExists = true) => {
  vi.stubEnv("NODE_ENV", nodeEnv);
  vi.doMock("node:fs", async (importOriginal) => ({
    ...(await importOriginal<typeof fs>()),
    existsSync: () => rootEnvExists,
  }));
  const loadEnvFile = vi.spyOn(process, "loadEnvFile").mockImplementation(() => undefined);
  vi.resetModules();
  return { config: await import("../next.config"), loadEnvFile };
};

afterEach(() => {
  vi.doUnmock("node:fs");
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe("security headers", () => {
  it("enables HSTS, clickjacking, referrer and permissions protections", async () => {
    const { securityHeaders } = (await loadConfig("production")).config;
    const headerValue = (key: string): string | undefined =>
      securityHeaders.find((header) => header.key === key)?.value;

    expect(headerValue("Strict-Transport-Security")).toBe("max-age=63072000; includeSubDomains");
    expect(headerValue("X-Content-Type-Options")).toBe("nosniff");
    expect(headerValue("X-Frame-Options")).toBe("DENY");
    expect(headerValue("Referrer-Policy")).toBe("strict-origin-when-cross-origin");
    expect(headerValue("Permissions-Policy")).toContain("camera=()");
    expect(headerValue("Permissions-Policy")).toContain("geolocation=()");
    expect(headerValue("Permissions-Policy")).toContain("microphone=()");
  });

  it("keeps the per-request CSP out of the static headers", async () => {
    const { securityHeaders } = (await loadConfig("production")).config;

    expect(securityHeaders.map((header) => header.key)).not.toContain("Content-Security-Policy");
  });

  it("applies every header to all routes and hides the framework version", async () => {
    const { nextConfig, securityHeaders } = (await loadConfig("production")).config;
    const headers = nextConfig.headers;
    expect(headers).toBeDefined();
    if (headers === undefined) throw new Error("next.config.ts must export headers()");

    expect(await headers()).toEqual([{ source: "/(.*)", headers: securityHeaders }]);
    expect(nextConfig.poweredByHeader).toBe(false);
  });

  it("leaves HSTS out in development, so http://localhost does not pin the browser to https", async () => {
    const { securityHeaders } = (await loadConfig("development")).config;
    const keys = securityHeaders.map((header) => header.key);

    expect(keys).not.toContain("Strict-Transport-Security");
    expect(keys).toContain("X-Content-Type-Options");
    expect(keys).toContain("X-Frame-Options");
  });
});

describe("root .env", () => {
  it("is loaded in development, where pnpm dev keeps its settings", async () => {
    const { loadEnvFile } = await loadConfig("development");

    // The repository root, computed from this file rather than from the working directory.
    expect(loadEnvFile).toHaveBeenCalledWith(
      fileURLToPath(new URL("../../../.env", import.meta.url)),
    );
  });

  it("is optional in development", async () => {
    const { loadEnvFile } = await loadConfig("development", false);

    expect(loadEnvFile).not.toHaveBeenCalled();
  });

  it("is never read in production, which takes its settings from the environment", async () => {
    const { loadEnvFile } = await loadConfig("production");

    expect(loadEnvFile).not.toHaveBeenCalled();
  });
});
