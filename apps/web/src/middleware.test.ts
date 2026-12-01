import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";

import { buildContentSecurityPolicy, config, createNonce, middleware } from "./middleware";

function nonceFromPolicy(policy: string): string | undefined {
  return /'nonce-([^']+)'/.exec(policy)?.[1];
}

describe("content security policy", () => {
  it("builds a strict production policy around the request nonce", () => {
    const policy = buildContentSecurityPolicy("test-nonce", false);

    expect(policy).toContain("default-src 'self'");
    expect(policy).toContain("script-src 'self' 'nonce-test-nonce' 'strict-dynamic'");
    expect(policy).toContain("style-src 'self' 'nonce-test-nonce'");
    expect(policy).toContain("object-src 'none'");
    expect(policy).toContain("base-uri 'self'");
    expect(policy).toContain("form-action 'self'");
    expect(policy).toContain("frame-ancestors 'none'");
    expect(policy).toContain("upgrade-insecure-requests");
    expect(policy).not.toContain("'unsafe-inline'");
    expect(policy).not.toContain("'unsafe-eval'");
  });

  it("relaxes inline styles and eval for the development toolchain only", () => {
    const policy = buildContentSecurityPolicy("dev-nonce", true);

    expect(policy).toContain("script-src 'self' 'nonce-dev-nonce' 'strict-dynamic' 'unsafe-eval'");
    expect(policy).toContain("style-src 'self' 'unsafe-inline'");
    expect(policy).not.toContain("style-src 'self' 'nonce-dev-nonce'");
  });
});

describe("nonce", () => {
  it("is fresh for every request and safe inside a CSP source list", () => {
    const first = createNonce();
    const second = createNonce();

    expect(first).not.toBe(second);
    expect(first).toMatch(/^[A-Za-z0-9+/]+=*$/);
  });
});

describe("middleware", () => {
  it("sets the policy on the response and forwards the nonce to the renderer", () => {
    const response = middleware(new NextRequest("https://fairhour.example/"));
    const policy = response.headers.get("content-security-policy");
    const nonce = policy === null ? undefined : nonceFromPolicy(policy);

    expect(policy).not.toBeNull();
    expect(nonce).toBeDefined();
    expect(response.headers.get("x-middleware-request-x-nonce")).toBe(nonce);
  });

  it("uses a different nonce for each request", () => {
    const first = middleware(new NextRequest("https://fairhour.example/"));
    const second = middleware(new NextRequest("https://fairhour.example/"));

    expect(first.headers.get("content-security-policy")).not.toBe(
      second.headers.get("content-security-policy"),
    );
  });

  it("leaves API routes and static assets to the headers from next.config", () => {
    const matcher = config.matcher[0];

    expect(matcher?.source).toBe("/((?!api|_next/static|_next/image|favicon.ico).*)");
  });
});
