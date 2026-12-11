import { readFile, writeFile } from "node:fs/promises";
import type { Logger } from "pino";
import { describe, expect, it, vi } from "vitest";
import type { SessionResolver, WorkspaceRole } from "../context";
import { createRestHandler, type RestHandlerOptions } from "./handler";
import { buildOpenApiDocument } from "./openapi";
import { HttpProblem, PROBLEM_TYPES, httpProblem, jsonPointer, toProblem } from "./problem";
import type { ResourceStore, RestBackend } from "./routes";

const SESSION = {
  id: "session-1",
  userId: "user-1",
  expiresAt: new Date("2026-12-31T00:00:00Z"),
};

const WORKSPACE = {
  id: "11111111-1111-4111-8111-111111111111",
  membershipId: "22222222-2222-4222-8222-222222222222",
  role: "owner" as const,
};

function fakeLogger(): Logger {
  return { error: vi.fn() } as unknown as Logger;
}

function resolver(
  options: { session?: boolean; workspace?: boolean; role?: WorkspaceRole } = {},
): SessionResolver {
  return {
    resolve: () =>
      Promise.resolve({
        session: options.session === false ? null : SESSION,
        workspace:
          options.workspace === false
            ? null
            : options.role === undefined
              ? WORKSPACE
              : { ...WORKSPACE, role: options.role },
      }),
  };
}

interface StoreHarness {
  readonly store: ResourceStore;
  readonly list: ReturnType<typeof vi.fn>;
  readonly get: ReturnType<typeof vi.fn>;
  readonly create: ReturnType<typeof vi.fn>;
  readonly update: ReturnType<typeof vi.fn>;
  readonly remove: ReturnType<typeof vi.fn>;
}

function storeHarness(overrides: Partial<ResourceStore> = {}): StoreHarness {
  const list = vi.fn(() => Promise.resolve({ items: [], nextCursor: null }));
  const get = vi.fn(() => Promise.resolve(null));
  const create = vi.fn((input: unknown) => Promise.resolve(input));
  const update = vi.fn((_id: string, patch: unknown) => Promise.resolve(patch));
  const remove = vi.fn(() => Promise.resolve(true));
  return {
    store: { list, get, create, update, delete: remove, ...overrides },
    list,
    get,
    create,
    update,
    remove,
  };
}

function setup(
  options: {
    session?: boolean;
    workspace?: boolean;
    role?: WorkspaceRole;
    stores?: Partial<Record<keyof RestBackend, ResourceStore>>;
  } = {},
): {
  handler: (request: Request) => Promise<Response>;
  harness: Record<keyof RestBackend, StoreHarness>;
  options: RestHandlerOptions;
} {
  const harness = {
    clients: storeHarness(options.stores?.clients),
    projects: storeHarness(options.stores?.projects),
    tasks: storeHarness(options.stores?.tasks),
    timeEntries: storeHarness(options.stores?.timeEntries),
  };
  const handlerOptions: RestHandlerOptions = {
    resolver: resolver(options),
    backend: () => ({
      clients: harness.clients.store,
      projects: harness.projects.store,
      tasks: harness.tasks.store,
      timeEntries: harness.timeEntries.store,
    }),
    logger: fakeLogger(),
  };
  return { handler: createRestHandler(handlerOptions), harness, options: handlerOptions };
}

function request(path: string, init?: RequestInit): Request {
  return new Request(`https://fairhour.example${path}`, init);
}

async function body(response: Response): Promise<Record<string, unknown>> {
  return (await response.json()) as Record<string, unknown>;
}

const CLIENT = {
  name: "Acme",
  legalName: null,
  kind: "business",
  country: "IT",
  vatId: "01234567890",
  taxCode: null,
  email: "billing@acme.example",
  phone: null,
  addressLine1: null,
  addressLine2: null,
  postalCode: null,
  city: null,
  province: null,
  pec: null,
  sdiCode: null,
  isWithholdingAgent: false,
  currency: "EUR",
  billingMode: "hourly",
  fixedAmount: null,
  hoursPerDay: null,
  halfDayMaxHours: null,
  roundingKind: "none",
  roundingMinutes: null,
  roundingDirection: null,
  roundingScope: "entry",
  paymentTermsDays: 30,
  notes: null,
} as const;

describe("the OpenAPI document", () => {
  it("is served without authentication and describes every resource", async () => {
    const { handler } = setup({ session: false });
    const response = await handler(request("/api/v1/openapi.json"));

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("application/json; charset=utf-8");
    const document = await body(response);
    expect(document.openapi).toBe("3.1.0");
    const paths = document.paths as Record<string, unknown>;
    for (const path of [
      "/clients",
      "/clients/{id}",
      "/projects",
      "/projects/{id}",
      "/tasks",
      "/tasks/{id}",
      "/time-entries",
      "/time-entries/{id}",
      "/reports/time",
      "/invoices/compute",
      "/openapi.json",
    ]) {
      expect(paths, path).toHaveProperty(path);
    }
  });

  it("matches the committed snapshot", async () => {
    const snapshotUrl = new URL("./openapi.json", import.meta.url);
    const document = buildOpenApiDocument();
    if (process.env.UPDATE_OPENAPI === "1") {
      await writeFile(snapshotUrl, `${JSON.stringify(document, null, 2)}\n`, "utf8");
    }
    const saved = JSON.parse(await readFile(snapshotUrl, "utf8")) as unknown;
    expect(saved).toEqual(document);
  });

  it("uses unique operationIds that match the OpenAPI pattern", () => {
    const document = buildOpenApiDocument();
    const paths = document.paths as Record<string, Record<string, { operationId: string }>>;
    const operationIds = Object.values(paths).flatMap((operations) =>
      Object.values(operations).map((operation) => operation.operationId),
    );

    expect(operationIds).toContain("listTimeEntries");
    expect(operationIds).toContain("createClient");
    for (const operationId of operationIds) {
      expect(operationId).toMatch(/^[A-Za-z0-9._-]+$/);
    }
    expect(new Set(operationIds).size).toBe(operationIds.length);
  });

  it("generates input schemas for request bodies and output schemas for responses", () => {
    const document = buildOpenApiDocument();
    const paths = document.paths as Record<
      string,
      Record<string, { requestBody?: unknown; responses: Record<string, unknown> }>
    >;
    expect(paths["/clients"]?.post?.requestBody).toBeDefined();
    expect(paths["/clients"]?.get?.responses["200"]).toBeDefined();
  });
});

describe("problem details", () => {
  it("maps HttpProblem, zod, domain and unknown errors to RFC 9457 bodies", () => {
    const problem = toProblem(
      httpProblem(404, PROBLEM_TYPES.notFound, "missing", [
        { pointer: "/id", code: "custom", detail: "bad" },
      ]),
      "/clients/x",
    );
    expect(problem).toEqual({
      status: 404,
      body: {
        type: PROBLEM_TYPES.notFound,
        title: "Not Found",
        status: 404,
        detail: "missing",
        errors: [{ pointer: "/id", code: "custom", detail: "bad" }],
        instance: "/clients/x",
      },
    });

    const coded = Object.assign(new Error("gone"), { code: "not-found" });
    expect(toProblem(coded).body.type).toBe(PROBLEM_TYPES.notFound);

    expect(toProblem(new Error("secret")).body).toEqual({
      type: PROBLEM_TYPES.internal,
      title: "Internal Server Error",
      status: 500,
      detail: "The server could not complete the request",
    });
  });

  it("formats JSON Pointers", () => {
    expect(jsonPointer([])).toBe("");
    expect(jsonPointer(["a", 0, "b/c", "d~e"])).toBe("/a/0/b~1c/d~0e");
  });

  it("keeps the conventional title for every status", () => {
    for (const [status, type] of [
      [400, PROBLEM_TYPES.badRequest],
      [401, PROBLEM_TYPES.unauthorized],
      [403, PROBLEM_TYPES.forbidden],
      [409, PROBLEM_TYPES.conflict],
      [422, PROBLEM_TYPES.validation],
    ] as const) {
      expect(toProblem(httpProblem(status, type, "detail")).body.title).not.toBe("Error");
    }
  });

  it("can be constructed from an error without a detail", () => {
    const problem = new HttpProblem(400, PROBLEM_TYPES.badRequest, "Bad Request");
    expect(toProblem(problem).body.detail).toBeUndefined();
  });
});

describe("authentication and routing", () => {
  it("rejects a request without a session", async () => {
    const { handler } = setup({ session: false });
    const response = await handler(request("/api/v1/clients"));
    expect(response.status).toBe(401);
    expect(response.headers.get("content-type")).toBe("application/problem+json; charset=utf-8");
    expect((await body(response)).type).toBe(PROBLEM_TYPES.unauthorized);
  });

  it("rejects a request without a workspace", async () => {
    const { handler } = setup({ workspace: false });
    const response = await handler(request("/api/v1/clients"));
    expect(response.status).toBe(403);
  });

  it("returns 404 for an unknown endpoint and 405 with Allow for a wrong method", async () => {
    const { handler } = setup();
    expect((await handler(request("/api/v1/nope"))).status).toBe(404);
    expect((await handler(request("/not-the-api"))).status).toBe(404);

    const response = await handler(request("/api/v1/clients", { method: "PUT" }));
    expect(response.status).toBe(405);
    expect(response.headers.get("allow")).toBe("GET, POST");
  });

  it("logs server failures without leaking them", async () => {
    const failing: ResourceStore = {
      list: () => Promise.reject(new Error("database password")),
      get: () => Promise.resolve(null),
      create: () => Promise.reject(new Error("create")),
      update: () => Promise.resolve(null),
      delete: () => Promise.resolve(false),
    };
    const { handler, options } = setup({ stores: { clients: failing } });
    const response = await handler(request("/api/v1/clients"));

    expect(response.status).toBe(500);
    expect((await body(response)).detail).toBe("The server could not complete the request");
    expect(options.logger.error).toHaveBeenCalledWith(
      { method: "GET", path: "/api/v1/clients", status: 500 },
      "public API request failed",
    );
  });
});

describe("authorization", () => {
  it("rejects a viewer write with 403 before calling the store", async () => {
    const { handler, harness } = setup({ role: "viewer" });

    const response = await handler(
      request("/api/v1/clients", { method: "POST", body: JSON.stringify(CLIENT) }),
    );

    expect(response.status).toBe(403);
    expect((await body(response)).type).toBe(PROBLEM_TYPES.forbidden);
    expect(harness.clients.create).not.toHaveBeenCalled();
  });

  it("forbids a member from managing projects and tasks but allows tracking time", async () => {
    const { handler, harness } = setup({ role: "member" });

    const project = await handler(
      request("/api/v1/projects", { method: "POST", body: JSON.stringify({}) }),
    );
    expect(project.status).toBe(403);
    expect(harness.projects.create).not.toHaveBeenCalled();

    const task = await handler(
      request("/api/v1/tasks", { method: "POST", body: JSON.stringify({}) }),
    );
    expect(task.status).toBe(403);
    expect(harness.tasks.create).not.toHaveBeenCalled();

    const entry = await handler(
      request("/api/v1/time-entries", {
        method: "POST",
        body: JSON.stringify({
          projectId: null,
          taskId: null,
          description: "Work",
          startedAt: "2026-03-02T09:00:00Z",
          endedAt: "2026-03-02T10:00:00Z",
          billable: true,
        }),
      }),
    );
    expect(entry.status).toBe(201);
    expect(harness.timeEntries.create).toHaveBeenCalledTimes(1);
  });

  it("keeps reads available to a viewer", async () => {
    const { handler, harness } = setup({ role: "viewer" });
    harness.clients.list.mockResolvedValueOnce({ items: [], nextCursor: null });

    const response = await handler(request("/api/v1/clients"));

    expect(response.status).toBe(200);
  });
});

describe("clients resource", () => {
  it("lists clients with the parsed pagination parameters", async () => {
    const { handler, harness } = setup();
    harness.clients.list.mockResolvedValueOnce({
      items: [{ id: WORKSPACE.id, name: "Acme" }],
      nextCursor: "next",
    });

    const response = await handler(
      request("/api/v1/clients?limit=2&cursor=cursor&includeArchived=true&query=acme"),
    );

    expect(response.status).toBe(200);
    expect(await body(response)).toEqual({
      items: [{ id: WORKSPACE.id, name: "Acme" }],
      nextCursor: "next",
    });
    expect(harness.clients.list).toHaveBeenCalledWith({
      limit: 2,
      cursor: "cursor",
      includeArchived: true,
      query: "acme",
    });
  });

  it("creates a client, decodes money and decimals, and answers 201", async () => {
    const { handler, harness } = setup();
    const response = await handler(
      request("/api/v1/clients", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          ...CLIENT,
          billingMode: "fixed",
          fixedAmount: { amount: "100.00", currency: "EUR" },
        }),
      }),
    );

    expect(response.status).toBe(201);
    expect(harness.clients.create).toHaveBeenCalledTimes(1);
    const input = harness.clients.create.mock.calls[0]?.[0] as {
      fixedAmount: { amount: bigint; currency: string };
    };
    expect(input.fixedAmount).toEqual({ amount: 10000n, currency: "EUR" });
  });

  it("reports validation issues at their JSON Pointer and does not call the store", async () => {
    const { handler, harness } = setup();
    const response = await handler(
      request("/api/v1/clients", {
        method: "POST",
        body: JSON.stringify({ ...CLIENT, name: "" }),
      }),
    );

    expect(response.status).toBe(422);
    const problem = await body(response);
    expect(problem.type).toBe(PROBLEM_TYPES.validation);
    expect(problem.errors).toEqual(
      expect.arrayContaining([expect.objectContaining({ pointer: "/name" })]),
    );
    expect(harness.clients.create).not.toHaveBeenCalled();
  });

  it("rejects invalid JSON, a missing body and a non-object body", async () => {
    for (const init of [
      { method: "POST", body: "{" },
      { method: "POST" },
      { method: "POST", body: "null" },
    ] satisfies RequestInit[]) {
      const { handler } = setup();
      const response = await handler(request("/api/v1/clients", init));
      expect(response.status, String(init.body)).toBeGreaterThanOrEqual(400);
    }
  });

  it("gets, updates and deletes a client", async () => {
    const { handler, harness } = setup();
    harness.clients.get.mockResolvedValueOnce({ id: WORKSPACE.id, name: "Acme" });
    const get = await handler(request(`/api/v1/clients/${WORKSPACE.id}`));
    expect(get.status).toBe(200);
    expect(await body(get)).toEqual({ id: WORKSPACE.id, name: "Acme" });

    harness.clients.update.mockResolvedValueOnce({ id: WORKSPACE.id, name: "Renamed" });
    const patch = await handler(
      request(`/api/v1/clients/${WORKSPACE.id}`, {
        method: "PATCH",
        body: JSON.stringify({ name: "Renamed" }),
      }),
    );
    expect(patch.status).toBe(200);
    expect(harness.clients.update).toHaveBeenCalledWith(WORKSPACE.id, { name: "Renamed" });

    harness.clients.remove.mockResolvedValueOnce(true);
    const deleted = await handler(request(`/api/v1/clients/${WORKSPACE.id}`, { method: "DELETE" }));
    expect(deleted.status).toBe(204);
    expect(deleted.body).toBeNull();

    harness.clients.update.mockResolvedValueOnce(null);
    const missingUpdate = await handler(
      request(`/api/v1/clients/${WORKSPACE.id}`, {
        method: "PATCH",
        body: JSON.stringify({ name: "Renamed" }),
      }),
    );
    expect(missingUpdate.status).toBe(404);
  });

  it("answers 404 for a missing row and 422 for a malformed id", async () => {
    const { handler, harness } = setup();
    expect((await handler(request(`/api/v1/clients/${WORKSPACE.id}`))).status).toBe(404);
    expect((await handler(request("/api/v1/clients/not-a-uuid"))).status).toBe(422);
    harness.clients.remove.mockResolvedValueOnce(false);
    const missingDelete = await handler(
      request(`/api/v1/clients/${WORKSPACE.id}`, { method: "DELETE" }),
    );
    expect(missingDelete.status).toBe(404);
  });

  it("validates the cross-field rules of a client", async () => {
    const { handler } = setup();
    const cases = [
      { billingMode: "fixed", fixedAmount: null },
      { billingMode: "day-rate" },
      { roundingKind: "step" },
    ];
    for (const override of cases) {
      const response = await handler(
        request("/api/v1/clients", {
          method: "POST",
          body: JSON.stringify({ ...CLIENT, ...override }),
        }),
      );
      expect(response.status).toBe(422);
    }
  });
});

describe("projects, tasks and time entries", () => {
  const project = {
    clientId: WORKSPACE.id,
    name: "Website",
    code: null,
    description: null,
    currency: "EUR",
    billingMode: "hourly",
    fixedAmount: null,
    hoursPerDay: null,
    halfDayMaxHours: null,
    roundingKind: "none",
    roundingMinutes: null,
    roundingDirection: null,
    roundingScope: "entry",
    isBillable: true,
    color: null,
    startsOn: null,
    endsOn: null,
  };

  it("covers the project and task routes", async () => {
    const { handler, harness } = setup();
    harness.projects.list.mockResolvedValueOnce({ items: [], nextCursor: null });
    expect((await handler(request("/api/v1/projects"))).status).toBe(200);
    expect(harness.projects.list).toHaveBeenCalled();

    const createdProject = await handler(
      request("/api/v1/projects", { method: "POST", body: JSON.stringify(project) }),
    );
    expect(createdProject.status).toBe(201);

    harness.projects.update.mockResolvedValueOnce({ id: WORKSPACE.id });
    expect(
      (
        await handler(
          request(`/api/v1/projects/${WORKSPACE.id}`, {
            method: "PATCH",
            body: JSON.stringify({ name: "New" }),
          }),
        )
      ).status,
    ).toBe(200);

    harness.tasks.list.mockResolvedValueOnce({ items: [], nextCursor: null });
    expect((await handler(request("/api/v1/tasks"))).status).toBe(200);

    const createdTask = await handler(
      request("/api/v1/tasks", {
        method: "POST",
        body: JSON.stringify({
          projectId: WORKSPACE.id,
          name: "Design",
          description: null,
          estimateSeconds: "3600",
          isBillable: true,
          position: 0,
        }),
      }),
    );
    expect(createdTask.status).toBe(201);
    const taskInput = harness.tasks.create.mock.calls[0]?.[0] as { estimateSeconds: bigint };
    expect(taskInput.estimateSeconds).toBe(3600n);

    harness.timeEntries.list.mockResolvedValueOnce({
      items: [{ id: WORKSPACE.id, durationSeconds: 3600n }],
      nextCursor: null,
    });
    const entries = await handler(request("/api/v1/time-entries?includeDeleted=true&limit=5"));
    expect(entries.status).toBe(200);
    expect(await body(entries)).toEqual({
      items: [{ id: WORKSPACE.id, durationSeconds: "3600" }],
      nextCursor: null,
    });
    expect(harness.timeEntries.list).toHaveBeenCalledWith({
      limit: 5,
      includeDeleted: true,
    });
  });

  it("validates project dates, task seconds and time entry consistency", async () => {
    const { handler } = setup();
    const badProject = await handler(
      request("/api/v1/projects", {
        method: "POST",
        body: JSON.stringify({ ...project, startsOn: "2026-03-02", endsOn: "2026-03-01" }),
      }),
    );
    expect(badProject.status).toBe(422);

    const badTask = await handler(
      request("/api/v1/tasks", {
        method: "POST",
        body: JSON.stringify({
          projectId: WORKSPACE.id,
          name: "Design",
          description: null,
          estimateSeconds: "-1",
          isBillable: true,
          position: 0,
        }),
      }),
    );
    expect(badTask.status).toBe(422);

    for (const override of [
      { taskId: WORKSPACE.id, projectId: null },
      { startedAt: "2026-03-02T10:00:00Z", endedAt: "2026-03-02T09:00:00Z" },
    ]) {
      const response = await handler(
        request("/api/v1/time-entries", {
          method: "POST",
          body: JSON.stringify({
            projectId: null,
            taskId: null,
            description: "",
            startedAt: "2026-03-02T09:00:00Z",
            endedAt: null,
            billable: true,
            ...override,
          }),
        }),
      );
      expect(response.status).toBe(422);
    }
  });

  it("supports every time entry write", async () => {
    const { handler, harness } = setup();
    const create = await handler(
      request("/api/v1/time-entries", {
        method: "POST",
        body: JSON.stringify({
          projectId: null,
          taskId: null,
          description: "Work",
          startedAt: "2026-03-02T09:00:00Z",
          endedAt: "2026-03-02T10:00:00Z",
          billable: true,
        }),
      }),
    );
    expect(create.status).toBe(201);

    harness.timeEntries.get.mockResolvedValueOnce({ id: WORKSPACE.id });
    expect((await handler(request(`/api/v1/time-entries/${WORKSPACE.id}`))).status).toBe(200);

    harness.timeEntries.update.mockResolvedValueOnce({ id: WORKSPACE.id });
    expect(
      (
        await handler(
          request(`/api/v1/time-entries/${WORKSPACE.id}`, {
            method: "PATCH",
            body: JSON.stringify({ description: "Updated" }),
          }),
        )
      ).status,
    ).toBe(200);

    harness.timeEntries.remove.mockResolvedValueOnce(false);
    expect(
      (await handler(request(`/api/v1/time-entries/${WORKSPACE.id}`, { method: "DELETE" }))).status,
    ).toBe(404);
  });
});

describe("computations", () => {
  it("groups time entries into a report", async () => {
    const { handler } = setup();
    const response = await handler(
      request("/api/v1/reports/time", {
        method: "POST",
        body: JSON.stringify({
          timeZone: "Europe/Rome",
          period: "day",
          now: "2026-03-02T12:00:00Z",
          splitAtMidnight: false,
          entries: [
            {
              id: "e1",
              projectId: "p1",
              start: "2026-03-02T08:00:00Z",
              end: "2026-03-02T10:00:00Z",
            },
          ],
        }),
      }),
    );

    expect(response.status).toBe(200);
    const report = await body(response);
    const groups = report.groups as readonly { key: string; seconds: string }[];
    expect(groups).toHaveLength(1);
    expect(groups[0]?.key).toBe("2026-03-02");
    expect(groups[0]?.seconds).toBe("7200");
  });

  it("computes an invoice with the generic pack and rejects an unknown pack", async () => {
    const { handler } = setup();
    const payload = {
      packId: "generic",
      config: { taxLabel: "VAT", tax: { kind: "rate", rate: "20" } },
      input: {
        issueDate: "2026-03-15",
        currency: "GBP",
        client: {
          country: "GB",
          kind: "business",
          isWithholdingAgent: false,
          vatId: "GB123456789",
        },
        lines: [
          {
            id: "l1",
            kind: "service",
            description: "Design",
            quantity: "1",
            unit: "item",
            unitPrice: "100",
          },
        ],
      },
    };

    const response = await handler(
      request("/api/v1/invoices/compute", { method: "POST", body: JSON.stringify(payload) }),
    );
    expect(response.status).toBe(200);
    const result = await body(response);
    expect(result.computation).toBeDefined();

    const unknown = await handler(
      request("/api/v1/invoices/compute", {
        method: "POST",
        body: JSON.stringify({ ...payload, packId: "nope" }),
      }),
    );
    expect(unknown.status).toBe(404);
  });

  it("maps a tax-engine failure to a problem response", async () => {
    const { handler } = setup();
    const response = await handler(
      request("/api/v1/invoices/compute", {
        method: "POST",
        body: JSON.stringify({ packId: "generic", input: {} }),
      }),
    );
    expect(response.status).toBe(422);
  });
});

describe("domain error mapping", () => {
  it("maps repository codes and core/tax error classes", async () => {
    const { InvalidInstantError, InvalidBudgetError, MissingClockError } =
      await import("@fairhour/core");
    const { MissingRateError, DuplicateExchangeRateError } = await import("@fairhour/core");
    expect(toProblem(new InvalidInstantError("x")).status).toBe(400);
    expect(toProblem(new InvalidBudgetError("negative-consumed")).status).toBe(400);
    expect(toProblem(new MissingClockError()).status).toBe(500);
    expect(toProblem(new MissingRateError("hour")).status).toBe(404);
    expect(toProblem(new DuplicateExchangeRateError("EUR")).status).toBe(409);

    const { InvalidInputError, InvalidIsoDateError, RuleExecutionError } =
      await import("@fairhour/tax-core");
    expect(toProblem(new InvalidInputError([])).status).toBe(422);
    expect(toProblem(new InvalidIsoDateError("bad")).status).toBe(422);
    expect(toProblem(new RuleExecutionError("core", new Error("x"), "test")).status).toBe(500);

    for (const code of [
      "referenced-row",
      "conflict",
      "constraint-violation",
      "invalid-workspace-context",
      "last-owner",
      "invalid-invitation",
    ]) {
      const error = Object.assign(new Error(code), { code });
      expect(toProblem(error).status).toBeGreaterThanOrEqual(400);
    }
  });
});
