import { describe, expect, it, vi } from "vitest";

import type { FetchImplementation } from "./client";
import { InvalidApiPathError, createApiClient, resolveApiUrl } from "./client";

describe("resolveApiUrl", () => {
  it("resolves a path on the server, with or without a trailing slash", () => {
    expect(resolveApiUrl("https://fairhour.example", "/api/v1/me").toString()).toBe(
      "https://fairhour.example/api/v1/me",
    );
    expect(resolveApiUrl("https://fairhour.example/", "api/v1/me").toString()).toBe(
      "https://fairhour.example/api/v1/me",
    );
  });

  it("keeps a self-hosted base path", () => {
    expect(resolveApiUrl("https://fairhour.example/fairhour/", "api/v1/me").toString()).toBe(
      "https://fairhour.example/fairhour/api/v1/me",
    );
  });

  it("rejects paths that would leave the configured server", () => {
    for (const path of [
      "",
      "/",
      "../admin",
      "api/../../admin",
      "https://evil.example/steal",
      "//evil.example/steal",
      "mailto:someone@example.com",
    ]) {
      expect(() => resolveApiUrl("https://fairhour.example/fairhour", path), path).toThrow(
        InvalidApiPathError,
      );
    }
  });
});

describe("createApiClient", () => {
  const credentials = { serverUrl: "https://fairhour.example", token: "secret-token" };

  function fetchMock() {
    return vi.fn<FetchImplementation>((_input: string | URL | Request, _init?: RequestInit) =>
      Promise.resolve(new Response(null, { status: 204 })),
    );
  }

  it("sends the personal access token as a bearer token and accepts JSON", async () => {
    const fetchImplementation = fetchMock();
    const client = createApiClient(credentials, fetchImplementation);

    await client.request("/api/v1/me");

    expect(fetchImplementation).toHaveBeenCalledTimes(1);
    const call = fetchImplementation.mock.calls[0];
    if (call === undefined) throw new Error("The client did not call fetch");
    const [input, init] = call;
    if (!(input instanceof URL)) throw new Error("Expected a URL");
    expect(input.toString()).toBe("https://fairhour.example/api/v1/me");
    const headers = new Headers(init?.headers);
    expect(headers.get("Authorization")).toBe("Bearer secret-token");
    expect(headers.get("Accept")).toBe("application/json");
  });

  it("keeps the request init and caller headers, including a custom Accept", async () => {
    const fetchImplementation = fetchMock();
    const client = createApiClient(credentials, fetchImplementation);

    await client.request("/api/v1/reports", {
      method: "POST",
      body: "{}",
      headers: { "Content-Type": "application/json", Accept: "text/csv" },
    });

    const call = fetchImplementation.mock.calls[0];
    if (call === undefined) throw new Error("The client did not call fetch");
    const [, init] = call;
    expect(init?.method).toBe("POST");
    expect(init?.body).toBe("{}");
    const headers = new Headers(init?.headers);
    expect(headers.get("Content-Type")).toBe("application/json");
    expect(headers.get("Accept")).toBe("text/csv");
    expect(headers.get("Authorization")).toBe("Bearer secret-token");
  });

  it("does not call the server for an invalid path", () => {
    const fetchImplementation = fetchMock();
    const client = createApiClient(credentials, fetchImplementation);

    expect(() => client.request("https://evil.example/steal")).toThrow(InvalidApiPathError);
    expect(fetchImplementation).not.toHaveBeenCalled();
  });
});
