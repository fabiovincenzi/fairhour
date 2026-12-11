import { groupEntries } from "@fairhour/core";
import { computationToJson } from "@fairhour/tax-core";
import type * as z from "zod";
import type { WorkspaceRole } from "../context";
import type { WorkspaceAction } from "../permissions";
import { httpProblem, PROBLEM_TYPES } from "./problem";
import { toPageDto } from "./serialize";
import {
  clientCreateSchema,
  clientDtoSchema,
  clientListQuerySchema,
  clientPatchSchema,
  idParamsSchema,
  invoiceComputeBodySchema,
  invoiceComputationDtoSchema,
  pageSchema,
  problemDtoSchema,
  projectCreateSchema,
  projectDtoSchema,
  projectListQuerySchema,
  projectPatchSchema,
  taskCreateSchema,
  taskDtoSchema,
  taskListQuerySchema,
  taskPatchSchema,
  timeEntryCreateSchema,
  timeEntryDtoSchema,
  timeEntryListQuerySchema,
  timeEntryPatchSchema,
  timeReportBodySchema,
  timeReportDtoSchema,
} from "./schemas";
import { taxPackRegistry } from "../tax-packs";

export type HttpMethod = "GET" | "POST" | "PATCH" | "DELETE";

/** A collection or single-row store. Implementations wrap a repository or another data source. */
export interface ResourceStore {
  list(
    query: unknown,
  ): Promise<{ readonly items: readonly unknown[]; readonly nextCursor: string | null }>;
  get(id: string): Promise<unknown>;
  create(input: unknown): Promise<unknown>;
  update(id: string, patch: unknown): Promise<unknown>;
  /** Resolve `true` when a row was deleted; `false` when it did not exist. */
  delete(id: string): Promise<boolean>;
}

/** The data-backed resources of the public API, bound to one workspace and session. */
export interface RestBackend {
  readonly clients: ResourceStore;
  readonly projects: ResourceStore;
  readonly tasks: ResourceStore;
  readonly timeEntries: ResourceStore;
}

export type RestBackendFactory = (context: RestBackendContext) => RestBackend;

export interface RestBackendContext {
  readonly userId: string;
  readonly workspaceId: string;
  readonly membershipId: string;
  readonly role: WorkspaceRole;
}

export interface RouteExecution {
  readonly params: unknown;
  readonly query: unknown;
  readonly body: unknown;
  readonly backend: RestBackend;
}

export interface RouteDefinition {
  readonly method: HttpMethod;
  /** OpenAPI path template, e.g. `/clients/{id}`. */
  readonly path: string;
  readonly operationId: string;
  readonly summary: string;
  readonly tags: readonly string[];
  readonly params?: z.ZodType;
  readonly query?: z.ZodType;
  readonly body?: z.ZodType;
  /** The workspace action the caller's role must grant before the route runs (PERMISSION_MATRIX). */
  readonly authorize?: WorkspaceAction;
  readonly successStatus: number;
  readonly response?: z.ZodType;
  run(input: RouteExecution): unknown;
}

interface ResourceRouteOptions {
  readonly tag: string;
  readonly path: string;
  readonly singular: string;
  readonly listQuery: z.ZodType;
  readonly create: z.ZodType;
  readonly patch: z.ZodType;
  readonly dto: z.ZodType;
  readonly store: (backend: RestBackend) => ResourceStore;
  readonly readAction: WorkspaceAction;
  readonly writeAction: WorkspaceAction;
}

function notFound(singular: string): never {
  throw httpProblem(404, PROBLEM_TYPES.notFound, `${singular} not found`);
}

/** `"Time entries"` → `"TimeEntries"`; keeps operationIds valid (`^[A-Za-z0-9._-]+$`). */
function pascalCase(value: string): string {
  return value
    .split(/[^A-Za-z0-9]+/)
    .filter((word) => word !== "")
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join("");
}

function resourceRoutes({
  tag,
  path,
  singular,
  listQuery,
  create,
  patch,
  dto,
  store,
  readAction,
  writeAction,
}: ResourceRouteOptions): readonly RouteDefinition[] {
  const collection = pascalCase(tag);
  const resource = pascalCase(singular);
  return [
    {
      method: "GET",
      path,
      operationId: `list${collection}`,
      summary: `List ${tag.toLowerCase()}`,
      tags: [tag],
      query: listQuery,
      authorize: readAction,
      successStatus: 200,
      response: pageSchema(dto),
      run: async ({ query, backend }) => toPageDto(await store(backend).list(query)),
    },
    {
      method: "POST",
      path,
      operationId: `create${resource}`,
      summary: `Create a ${singular.toLowerCase()}`,
      tags: [tag],
      body: create,
      authorize: writeAction,
      successStatus: 201,
      response: dto,
      run: async ({ body, backend }) => store(backend).create(body),
    },
    {
      method: "GET",
      path: `${path}/{id}`,
      operationId: `get${resource}`,
      summary: `Get a ${singular.toLowerCase()}`,
      tags: [tag],
      params: idParamsSchema,
      authorize: readAction,
      successStatus: 200,
      response: dto,
      run: async ({ params, backend }) => {
        const { id } = idParamsSchema.parse(params);
        const item = await store(backend).get(id);
        return item ?? notFound(singular);
      },
    },
    {
      method: "PATCH",
      path: `${path}/{id}`,
      operationId: `update${resource}`,
      summary: `Update a ${singular.toLowerCase()}`,
      tags: [tag],
      params: idParamsSchema,
      body: patch,
      authorize: writeAction,
      successStatus: 200,
      response: dto,
      run: async ({ params, body, backend }) => {
        const { id } = idParamsSchema.parse(params);
        const item = await store(backend).update(id, body);
        return item ?? notFound(singular);
      },
    },
    {
      method: "DELETE",
      path: `${path}/{id}`,
      operationId: `delete${resource}`,
      summary: `Delete a ${singular.toLowerCase()}`,
      tags: [tag],
      params: idParamsSchema,
      authorize: writeAction,
      successStatus: 204,
      run: async ({ params, backend }) => {
        const { id } = idParamsSchema.parse(params);
        if (!(await store(backend).delete(id))) notFound(singular);
        return undefined;
      },
    },
  ];
}

const timeReportRoute: RouteDefinition = {
  method: "POST",
  path: "/reports/time",
  operationId: "computeTimeReport",
  summary: "Group tracked time into a report",
  tags: ["Reports"],
  body: timeReportBodySchema,
  authorize: "reports:read",
  successStatus: 200,
  response: timeReportDtoSchema,
  run: ({ body }) => {
    const input = body as z.infer<typeof timeReportBodySchema>;
    const groups = groupEntries(input.entries, {
      timeZone: input.timeZone,
      period: input.period,
      ...(input.now === undefined ? {} : { now: input.now }),
      ...(input.splitAtMidnight === undefined ? {} : { splitAtMidnight: input.splitAtMidnight }),
    });
    return { groups };
  },
};

const invoiceComputeRoute: RouteDefinition = {
  method: "POST",
  path: "/invoices/compute",
  operationId: "computeInvoice",
  summary: "Compute an invoice with an installed tax pack",
  tags: ["Invoices"],
  body: invoiceComputeBodySchema,
  authorize: "workspace:read",
  successStatus: 200,
  response: invoiceComputationDtoSchema,
  run: ({ body }) => {
    const input = body as z.infer<typeof invoiceComputeBodySchema>;
    const pack = taxPackRegistry.get(input.packId);
    if (pack === undefined) {
      throw httpProblem(404, PROBLEM_TYPES.notFound, `Unknown tax pack "${input.packId}"`);
    }
    const computation = pack.handle.compute(input.config ?? {}, input.input);
    return { computation: computationToJson(computation) };
  },
};

/**
 * Every public API route. The list is the single source of truth for both request dispatch and
 * the generated OpenAPI document, so an endpoint cannot exist in one and be missing from the other.
 */
export const restRoutes: readonly RouteDefinition[] = [
  ...resourceRoutes({
    tag: "Clients",
    path: "/clients",
    singular: "client",
    listQuery: clientListQuerySchema,
    create: clientCreateSchema,
    patch: clientPatchSchema,
    dto: clientDtoSchema,
    store: (backend) => backend.clients,
    readAction: "workspace:read",
    writeAction: "projects:manage",
  }),
  ...resourceRoutes({
    tag: "Projects",
    path: "/projects",
    singular: "project",
    listQuery: projectListQuerySchema,
    create: projectCreateSchema,
    patch: projectPatchSchema,
    dto: projectDtoSchema,
    store: (backend) => backend.projects,
    readAction: "workspace:read",
    writeAction: "projects:manage",
  }),
  ...resourceRoutes({
    tag: "Tasks",
    path: "/tasks",
    singular: "task",
    listQuery: taskListQuerySchema,
    create: taskCreateSchema,
    patch: taskPatchSchema,
    dto: taskDtoSchema,
    store: (backend) => backend.tasks,
    readAction: "workspace:read",
    writeAction: "projects:manage",
  }),
  ...resourceRoutes({
    tag: "Time entries",
    path: "/time-entries",
    singular: "time entry",
    listQuery: timeEntryListQuerySchema,
    create: timeEntryCreateSchema,
    patch: timeEntryPatchSchema,
    dto: timeEntryDtoSchema,
    store: (backend) => backend.timeEntries,
    readAction: "workspace:read",
    writeAction: "time:track",
  }),
  timeReportRoute,
  invoiceComputeRoute,
];

/** The shared error responses every authenticated operation documents. */
export const errorResponseSchemas = {
  400: { description: "Malformed request", schema: problemDtoSchema },
  401: { description: "Authentication required", schema: problemDtoSchema },
  403: { description: "Workspace access required", schema: problemDtoSchema },
  404: { description: "Resource not found", schema: problemDtoSchema },
  409: { description: "Conflict", schema: problemDtoSchema },
  422: { description: "Validation failed", schema: problemDtoSchema },
  500: { description: "Internal error", schema: problemDtoSchema },
} as const;
