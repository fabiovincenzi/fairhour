/** Where signed-out users are sent, and the pages they may see without a session. */
export const signInPath = "/sign-in";

export const authPaths = ["/sign-in", "/sign-up", "/check-email"] as const;

/** Pages that never require a session: the auth pages, the offline fallback and share views. */
const publicPaths: readonly string[] = [...authPaths, "/offline", "/share"];

/** Better Auth's session cookie (the `__Secure-` variant is used over HTTPS in production). */
export const sessionCookieNames = [
  "better-auth.session_token",
  "__Secure-better-auth.session_token",
] as const;

export function isPublicPath(pathname: string): boolean {
  return publicPaths.some((path) => pathname === path || pathname.startsWith(`${path}/`));
}

/**
 * A safe post-sign-in destination: a same-origin absolute path. Anything else (another origin,
 * `//host`, `/\host`, a path with control characters) falls back to the dashboard, so the
 * parameter cannot be used as an open redirect. Auth pages also fall back, to avoid loops.
 */
export function safeCallbackPath(value: string | null | undefined): string {
  if (value === null || value === undefined) return "/";
  if (!value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) return "/";
  // eslint-disable-next-line no-control-regex -- rejecting control characters is the point
  if (/[\u0000-\u001f\u007f\\]/.test(value)) return "/";
  const pathname = value.split(/[?#]/, 1)[0] ?? "/";
  if (isPublicPath(pathname)) return "/";
  return value;
}
