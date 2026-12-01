import { describe, expect, it } from "vitest";

import { nextConfig, securityHeaders } from "../next.config";

const headerValue = (key: string): string | undefined =>
  securityHeaders.find((header) => header.key === key)?.value;

describe("security headers", () => {
  it("enables HSTS, clickjacking, referrer and permissions protections", () => {
    expect(headerValue("Strict-Transport-Security")).toBe("max-age=63072000; includeSubDomains");
    expect(headerValue("X-Content-Type-Options")).toBe("nosniff");
    expect(headerValue("X-Frame-Options")).toBe("DENY");
    expect(headerValue("Referrer-Policy")).toBe("strict-origin-when-cross-origin");
    expect(headerValue("Permissions-Policy")).toContain("camera=()");
    expect(headerValue("Permissions-Policy")).toContain("geolocation=()");
    expect(headerValue("Permissions-Policy")).toContain("microphone=()");
  });

  it("keeps the per-request CSP out of the static headers", () => {
    expect(securityHeaders.map((header) => header.key)).not.toContain("Content-Security-Policy");
  });

  it("applies every header to all routes and hides the framework version", async () => {
    const headers = nextConfig.headers;
    expect(headers).toBeDefined();
    if (headers === undefined) throw new Error("next.config.ts must export headers()");

    expect(await headers()).toEqual([{ source: "/(.*)", headers: securityHeaders }]);
    expect(nextConfig.poweredByHeader).toBe(false);
  });
});
