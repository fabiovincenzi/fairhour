import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";

import {
  buildContentSecurityPolicy,
  config,
  createNonce,
  middleware,
  signInRedirect,
} from "./middleware";

/** A signed-in request for a page: the middleware sets the CSP instead of redirecting. */
function signedInDocument(): NextRequest {
  return new NextRequest("https://fairhour.example/", {
    headers: { cookie: "better-auth.session_token=test" },
  });
}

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

  it("does not upgrade requests to https in development, where the app runs on http://localhost", () => {
    expect(buildContentSecurityPolicy("dev-nonce", true)).not.toContain(
      "upgrade-insecure-requests",
    );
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
    const response = middleware(signedInDocument());
    const policy = response.headers.get("content-security-policy");
    const nonce = policy === null ? undefined : nonceFromPolicy(policy);

    expect(policy).not.toBeNull();
    expect(nonce).toBeDefined();
    expect(response.headers.get("x-middleware-request-x-nonce")).toBe(nonce);
  });

  it("uses a different nonce for each request", () => {
    const first = middleware(signedInDocument());
    const second = middleware(signedInDocument());

    expect(first.headers.get("content-security-policy")).not.toBe(
      second.headers.get("content-security-policy"),
    );
  });

  it("leaves API routes and static assets to the headers from next.config", () => {
    const matcher = config.matcher[0];

    expect(matcher?.source).toBe("/((?!api|_next/static|_next/image|favicon.ico).*)");
  });
});

describe("sign-in redirect", () => {
  function request(path: string, cookie?: string): NextRequest {
    return new NextRequest(new URL(path, "http://localhost:3000"), {
      ...(cookie === undefined ? {} : { headers: { cookie } }),
    });
  }

  it("sends a signed-out request for an app page to sign-in, remembering the page", () => {
    const response = signInRedirect(request("/projects?tab=open"));
    expect(response?.status).toBe(307);
    const location = new URL(response?.headers.get("location") ?? "");
    expect(location.pathname).toBe("/sign-in");
    expect(location.searchParams.get("next")).toBe("/projects?tab=open");
  });

  it("does not add a next parameter for the dashboard", () => {
    const location = signInRedirect(request("/"))?.headers.get("location") ?? "";
    expect(new URL(location).search).toBe("");
  });

  it.each([
    "/sign-in",
    "/sign-up",
    "/check-email",
    "/offline",
    "/sw.js",
    "/manifest.webmanifest",
    "/icons/icon.svg",
  ])("lets %s through without a session", (path) => {
    expect(signInRedirect(request(path))).toBeNull();
  });

  it.each(["better-auth.session_token=abc", "__Secure-better-auth.session_token=abc"])(
    "lets a request with a session cookie through (%s)",
    (cookie) => {
      expect(signInRedirect(request("/account", cookie))).toBeNull();
    },
  );

  it("redirects from the middleware before setting the CSP", () => {
    const response = middleware(request("/account"));
    expect(response.status).toBe(307);
    expect(response.headers.get("Content-Security-Policy")).toBeNull();
  });
});
