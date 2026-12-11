import * as z from "zod";
import { errorResponseSchemas, restRoutes, type RouteDefinition } from "./routes";
import { problemDtoSchema } from "./schemas";

/** OpenAPI 3.1 is a JSON Schema 2020-12 dialect; zod's default target matches it. */
const JSON_SCHEMA_DIALECT = "https://json-schema.org/draft/2020-12/schema";

/** The prefix every public REST route lives under. */
export const API_PREFIX = "/api/v1";

type JsonObject = Record<string, unknown>;

/** Convert a zod schema to a JSON Schema object, dropping the fields OpenAPI does not accept. */
export function zodToJsonSchema(schema: z.ZodType, io: "input" | "output"): JsonObject {
  const generated = z.toJSONSchema(schema, {
    io,
    target: "draft-2020-12",
    unrepresentable: "any",
  }) as JsonObject;
  const result = { ...generated };
  delete result.$schema;
  delete result["~standard"];
  return result;
}

function propertiesOf(schema: JsonObject): Readonly<Record<string, JsonObject>> {
  const properties = schema.properties;
  if (typeof properties !== "object" || properties === null) return {};
  return properties as Readonly<Record<string, JsonObject>>;
}

function requiredOf(schema: JsonObject): ReadonlySet<string> {
  const required = schema.required;
  if (!Array.isArray(required)) return new Set();
  return new Set(required.filter((name): name is string => typeof name === "string"));
}

function parametersFor(
  schema: z.ZodType | undefined,
  location: "path" | "query",
): readonly JsonObject[] {
  if (schema === undefined) return [];
  const json = zodToJsonSchema(schema, "input");
  const required = requiredOf(json);
  return Object.entries(propertiesOf(json)).map(([name, property]) => ({
    name,
    in: location,
    required: location === "path" || required.has(name),
    schema: property,
  }));
}

function successResponse(route: RouteDefinition): JsonObject {
  const response: JsonObject = {
    description:
      route.successStatus === 201
        ? "Created"
        : route.successStatus === 204
          ? "Deleted"
          : "Successful response",
  };
  if (route.successStatus !== 204 && route.response !== undefined) {
    response.content = {
      "application/json": { schema: zodToJsonSchema(route.response, "output") },
    };
  }
  return response;
}

function operationFor(route: RouteDefinition): JsonObject {
  const parameters = [
    ...parametersFor(route.params, "path"),
    ...parametersFor(route.query, "query"),
  ];
  const responses: JsonObject = {
    [String(route.successStatus)]: successResponse(route),
  };
  for (const [status, error] of Object.entries(errorResponseSchemas)) {
    responses[status] = {
      description: error.description,
      content: {
        "application/problem+json": { schema: { $ref: "#/components/schemas/Problem" } },
      },
    };
  }

  return {
    operationId: route.operationId,
    summary: route.summary,
    tags: route.tags,
    ...(parameters.length === 0 ? {} : { parameters }),
    ...(route.body === undefined
      ? {}
      : {
          requestBody: {
            required: true,
            content: {
              "application/json": { schema: zodToJsonSchema(route.body, "input") },
            },
          },
        }),
    responses,
  };
}

function pathsFor(routes: readonly RouteDefinition[]): JsonObject {
  const paths: Record<string, Record<string, unknown>> = {};
  for (const route of routes) {
    const path = paths[route.path] ?? {};
    path[route.method.toLowerCase()] = operationFor(route);
    paths[route.path] = path;
  }

  paths["/openapi.json"] = {
    get: {
      operationId: "getOpenApiDocument",
      summary: "The OpenAPI 3.1 description of this API",
      tags: ["Meta"],
      security: [],
      responses: {
        "200": {
          description: "The OpenAPI document",
          content: { "application/json": { schema: { type: "object" } } },
        },
      },
    },
  };

  return paths;
}

/**
 * Build the OpenAPI 3.1 document. It is generated from the same zod schemas that validate every
 * request and from the route table that dispatches them, so the contract and the server cannot
 * drift. The committed snapshot in `openapi.json` is compared on every test run.
 */
export function buildOpenApiDocument(): JsonObject {
  return {
    openapi: "3.1.0",
    jsonSchemaDialect: JSON_SCHEMA_DIALECT,
    info: {
      title: "Fairhour API",
      version: "1.0.0",
      description:
        "The versioned public REST API: clients, projects, tasks, time entries, time reports and invoice computations.",
    },
    servers: [{ url: API_PREFIX }],
    tags: [
      { name: "Clients" },
      { name: "Projects" },
      { name: "Tasks" },
      { name: "Time entries" },
      { name: "Reports" },
      { name: "Invoices" },
      { name: "Meta" },
    ],
    paths: pathsFor(restRoutes),
    components: {
      schemas: {
        Problem: zodToJsonSchema(problemDtoSchema, "output"),
      },
    },
  };
}
