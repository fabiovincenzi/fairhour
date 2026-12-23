import { NextResponse, type NextRequest } from "next/server";

import { isPublicPath, sessionCookieNames, signInPath } from "./lib/auth/paths";

const isDevelopment = process.env.NODE_ENV === "development";

/**
 * A fresh, unguessable nonce for every request. Next.js parses the `'nonce-…'` source from the
 * CSP header we set on the request and adds it to the scripts and styles it renders itself.
 */
export function createNonce(): string {
  return Buffer.from(crypto.randomUUID()).toString("base64");
}

/**
 * Strict, nonce-based CSP (Next.js CSP guide). Development keeps `'unsafe-eval'` for React's
 * debugging and `'unsafe-inline'` for the injected styles; production allows neither.
 */
export function buildContentSecurityPolicy(nonce: string, development = isDevelopment): string {
  const scriptSources = ["'self'", `'nonce-${nonce}'`, "'strict-dynamic'"];
  if (development) scriptSources.push("'unsafe-eval'");

  const styleSources = development ? ["'self'", "'unsafe-inline'"] : ["'self'", `'nonce-${nonce}'`];

  const directives = [
    "default-src 'self'",
    `script-src ${scriptSources.join(" ")}`,
    `style-src ${styleSources.join(" ")}`,
    "img-src 'self' blob: data:",
    "font-src 'self'",
    "connect-src 'self'",
    "worker-src 'self' blob:",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ];
  // Over plain http://localhost the browser would rewrite every asset to https and load nothing.
  if (!development) directives.push("upgrade-insecure-requests");
  return directives.join("; ");
}

/** Files served from `public/` or by a metadata route (`/sw.js`, `/manifest.webmanifest`, icons). */
function isStaticFile(pathname: string): boolean {
  return /\.[a-z0-9]+$/i.test(pathname);
}

/**
 * Optimistic route protection: a request for an app page without a session cookie is sent to the
 * sign-in page, remembering where it was going. The cookie is only a hint; the `(app)` layout
 * validates the session against the database and the `(auth)` layout sends signed-in users away
 * from the auth pages, so a stale cookie never causes a redirect loop.
 */
export function signInRedirect(request: NextRequest): NextResponse | null {
  const { pathname, search } = request.nextUrl;
  if (isPublicPath(pathname) || isStaticFile(pathname)) return null;
  if (sessionCookieNames.some((name) => request.cookies.has(name))) return null;

  const url = request.nextUrl.clone();
  url.pathname = signInPath;
  url.search = "";
  if (pathname !== "/") url.searchParams.set("next", `${pathname}${search}`);
  return NextResponse.redirect(url);
}

export function middleware(request: NextRequest): NextResponse {
  const redirect = signInRedirect(request);
  if (redirect !== null) return redirect;

  const nonce = createNonce();
  const contentSecurityPolicy = buildContentSecurityPolicy(nonce);

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", contentSecurityPolicy);

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set("Content-Security-Policy", contentSecurityPolicy);

  return response;
}

export const config = {
  // Documents only: static assets and API responses do not render a nonce. Prefetches are skipped
  // because they fetch an RSC payload, not a page.
  matcher: [
    {
      source: "/((?!api|_next/static|_next/image|favicon.ico).*)",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
  ],
};
