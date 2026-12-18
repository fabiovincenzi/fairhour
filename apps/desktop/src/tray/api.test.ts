import { describe, expect, it, vi } from "vitest";
import type { Mock } from "vitest";

import type { ApiClient } from "../lib/api/client";
import { createTrayApi, TrayApiError } from "./api";

const PROJECT_A = "4d1c2a3e-7b8f-4a6d-9c0e-5f6a7b8c9d0e";
const PROJECT_B = "9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d";
const ENTRY_ID = "11111111-2222-4333-8444-555555555555";
const START = "2026-05-01T09:00:00.000Z";

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function parseBody(init?: RequestInit): unknown {
  const body = init?.body;
  if (typeof body !== "string") throw new Error("Expected a JSON string body");
  return JSON.parse(body) as unknown;
}

function apiReturning(response: () => Response): {
  readonly api: ReturnType<typeof createTrayApi>;
  readonly request: Mock<ApiClient["request"]>;
} {
  const request = vi.fn<ApiClient["request"]>(() => Promise.resolve(response()));
  return { api: createTrayApi({ request }), request };
}

describe("createTrayApi.listProjects", () => {
  it("reads the projects and hides the archived ones", async () => {
    const { api, request } = apiReturning(() =>
      json({
        items: [
          { id: PROJECT_A, name: "Website", archivedAt: null },
          { id: PROJECT_B, name: "Old", archivedAt: "2026-04-01T00:00:00.000Z" },
        ],
        nextCursor: null,
      }),
    );

    await expect(api.listProjects()).resolves.toEqual([{ id: PROJECT_A, name: "Website" }]);
    expect(request).toHaveBeenCalledWith("/api/v1/projects?limit=200");
  });
});

describe("createTrayApi.runningTimer", () => {
  it("returns the entry that has not ended yet", async () => {
    const { api, request } = apiReturning(() =>
      json({
        items: [
          { id: ENTRY_ID, projectId: PROJECT_A, startedAt: START, endedAt: START },
          { id: PROJECT_B, projectId: PROJECT_B, startedAt: START, endedAt: null },
        ],
        nextCursor: null,
      }),
    );

    await expect(api.runningTimer()).resolves.toEqual({
      entryId: PROJECT_B,
      projectId: PROJECT_B,
      startedAt: START,
    });
    expect(request).toHaveBeenCalledWith("/api/v1/time-entries?limit=200");
  });

  it("returns null when nothing runs", async () => {
    const { api } = apiReturning(() =>
      json({
        items: [{ id: ENTRY_ID, projectId: null, startedAt: START, endedAt: START }],
        nextCursor: null,
      }),
    );

    await expect(api.runningTimer()).resolves.toBeNull();
  });
});

describe("createTrayApi.start", () => {
  it("creates a running desktop entry for the project", async () => {
    const { api, request } = apiReturning(() =>
      json({ id: ENTRY_ID, projectId: PROJECT_A, startedAt: START, endedAt: null }, 201),
    );

    await expect(api.start(PROJECT_A, START)).resolves.toEqual({
      entryId: ENTRY_ID,
      projectId: PROJECT_A,
      startedAt: START,
    });

    const call = request.mock.calls[0];
    expect(call?.[0]).toBe("/api/v1/time-entries");
    expect(call?.[1]?.method).toBe("POST");
    expect(parseBody(call?.[1])).toEqual({
      projectId: PROJECT_A,
      taskId: null,
      description: "",
      startedAt: START,
      endedAt: null,
      billable: true,
      source: "desktop",
    });
  });
});

describe("createTrayApi.stop", () => {
  it("patches the running entry with the end instant", async () => {
    const { api, request } = apiReturning(() => json({ id: ENTRY_ID, endedAt: START }));

    await api.stop(ENTRY_ID, START);

    const call = request.mock.calls[0];
    expect(call?.[0]).toBe(`/api/v1/time-entries/${ENTRY_ID}`);
    expect(call?.[1]?.method).toBe("PATCH");
    expect(parseBody(call?.[1])).toEqual({ endedAt: START });
  });

  it("accepts an empty success body", async () => {
    const { api } = apiReturning(() => new Response(null, { status: 204 }));

    await expect(api.stop(ENTRY_ID, START)).resolves.toBeUndefined();
  });
});

describe("createTrayApi errors", () => {
  it("turns a problem+json body into a TrayApiError", async () => {
    const { api } = apiReturning(() =>
      json({ title: "Forbidden", detail: "The token lacks the write scope" }, 403),
    );

    const error = await api.listProjects().catch((reason: unknown) => reason);
    expect(error).toBeInstanceOf(TrayApiError);
    expect(error).toMatchObject({ status: 403, message: "The token lacks the write scope" });
  });

  it("falls back to the status text for a non-JSON error", async () => {
    const { api } = apiReturning(
      () => new Response("nope", { status: 500, statusText: "Server Error" }),
    );

    await expect(api.listProjects()).rejects.toMatchObject({
      status: 500,
      message: "Server Error",
    });
  });
});
