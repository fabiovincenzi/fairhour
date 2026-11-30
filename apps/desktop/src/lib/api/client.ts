import type { Credentials } from "../auth/credentials";

export type FetchImplementation = (
  input: string | URL | Request,
  init?: RequestInit,
) => Promise<Response>;

export class InvalidApiPathError extends Error {
  constructor(path: string) {
    super(`Invalid Fairhour API path: ${path}`);
    this.name = "InvalidApiPathError";
  }
}

/**
 * Resolves a path against a Fairhour server without letting it leave that server: absolute URLs,
 * protocol-relative URLs and `..` segments are rejected before the request is made.
 */
export function resolveApiUrl(serverUrl: string, path: string): URL {
  const base = `${serverUrl.replace(/\/+$/, "")}/`;
  const clean = path.replace(/^\/+/, "");
  if (
    path.startsWith("//") ||
    clean.length === 0 ||
    clean.includes("..") ||
    /^[a-z][a-z0-9+.-]*:/i.test(clean)
  ) {
    throw new InvalidApiPathError(path);
  }
  const url = new URL(clean, base);
  if (!url.href.startsWith(base)) throw new InvalidApiPathError(path);
  return url;
}

export interface ApiClient {
  /** Calls a path on the configured server with the personal access token as a bearer token. */
  request(path: string, init?: RequestInit): Promise<Response>;
}

/** Builds the authenticated client the desktop app uses for every request to its server. */
export function createApiClient(
  credentials: Credentials,
  fetchImplementation: FetchImplementation = fetch,
): ApiClient {
  return {
    request(path, init = {}) {
      const url = resolveApiUrl(credentials.serverUrl, path);
      const headers = new Headers(init.headers);
      headers.set("Authorization", `Bearer ${credentials.token}`);
      if (!headers.has("Accept")) headers.set("Accept", "application/json");
      return fetchImplementation(url, { ...init, headers });
    },
  };
}
