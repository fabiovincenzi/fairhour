import type { Logger } from "pino";
import type { SessionResolver } from "../context";
import { can } from "../permissions";
import { API_PREFIX, buildOpenApiDocument } from "./openapi";
import { httpProblem, PROBLEM_TYPES, problemResponse, toProblem } from "./problem";
import { restRoutes, type RestBackendFactory, type RouteDefinition } from "./routes";
import { toJsonValue } from "./serialize";

export interface RestHandlerOptions {
  readonly resolver: SessionResolver;
  readonly backend: RestBackendFactory;
  readonly logger: Logger;
}

export type RestHandler = (request: Request) => Promise<Response>;

interface Match {
  readonly route: RouteDefinition;
  readonly params: Readonly<Record<string, string>>;
}

/** Match a path against a route template (`/clients/{id}`); null when a segment differs. */
function matchRoute(route: RouteDefinition, segments: readonly string[]): Match | null {
  const template = route.path.split("/").filter((segment) => segment !== "");
  if (template.length !== segments.length) return null;

  const params: Record<string, string> = {};
  for (const [index, part] of template.entries()) {
    const value = segments[index] ?? "";
    if (part.startsWith("{") && part.endsWith("}")) {
      const name = part.slice(1, -1);
      params[name] = value;
    } else if (part !== value) {
      return null;
    }
  }
  return { route, params };
}

function jsonResponse(body: unknown, status: number): Response {
  if (status === 204) {
    return new Response(null, { status, headers: { "cache-control": "no-store" } });
  }
  return new Response(JSON.stringify(toJsonValue(body)), {
    status,
    headers: {
      "content-type": "application/json; charset=utf-8",
      "cache-control": "no-store",
    },
  });
}

async function readJson(request: Request): Promise<unknown> {
  const text = await request.text();
  if (text.trim() === "") {
    throw httpProblem(400, PROBLEM_TYPES.badRequest, "The request body is required");
  }
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw httpProblem(400, PROBLEM_TYPES.badRequest, "The request body is not valid JSON");
  }
}

function queryObject(url: URL): Record<string, string> {
  const result: Record<string, string> = {};
  for (const [key, value] of url.searchParams) result[key] = value;
  return result;
}

/**
 * Build the handler for `GET|POST|PATCH|DELETE /api/v1/**`.
 *
 * The handler owns the cross-cutting behaviour of the public API: the OpenAPI document is public,
 * every other operation needs a session and a workspace, request params/query/body are parsed by
 * the route's zod schema, and every failure becomes an RFC 9457 problem+json response. The
 * workspace-scoped data access is injected as a {@link RestBackendFactory}, so the API package
 * keeps no dependency on the database layer.
 */
export function createRestHandler({ resolver, backend, logger }: RestHandlerOptions): RestHandler {
  return async (request) => {
    const url = new URL(request.url);
    const instance = url.pathname;

    try {
      if (url.pathname === `${API_PREFIX}/openapi.json`) {
        return jsonResponse(buildOpenApiDocument(), 200);
      }

      const relative = url.pathname.startsWith(API_PREFIX)
        ? url.pathname.slice(API_PREFIX.length)
        : url.pathname;
      const segments = relative.split("/").filter((segment) => segment !== "");

      const matches = restRoutes
        .map((route) => matchRoute(route, segments))
        .filter((match): match is Match => match !== null);
      const match = matches.find((candidate) => candidate.route.method === request.method);
      if (match === undefined) {
        if (matches.length > 0) {
          const methods = [...new Set(matches.map((candidate) => candidate.route.method))].sort();
          const response = problemResponse(
            httpProblem(405, PROBLEM_TYPES.methodNotAllowed, "Method not allowed"),
            instance,
          );
          response.headers.set("allow", methods.join(", "));
          return response;
        }
        throw httpProblem(404, PROBLEM_TYPES.notFound, "No such endpoint");
      }

      const resolved = await resolver.resolve(request);
      if (resolved.session === null) {
        throw httpProblem(401, PROBLEM_TYPES.unauthorized, "Authentication required");
      }
      if (resolved.workspace === null) {
        throw httpProblem(403, PROBLEM_TYPES.forbidden, "No workspace selected");
      }

      const { route, params } = match;
      if (route.authorize !== undefined && !can(resolved.workspace.role, route.authorize)) {
        throw httpProblem(403, PROBLEM_TYPES.forbidden, "Your role does not allow this operation");
      }

      const services = backend({
        userId: resolved.session.userId,
        workspaceId: resolved.workspace.id,
        membershipId: resolved.workspace.membershipId,
        role: resolved.workspace.role,
      });

      const parsedParams = route.params === undefined ? params : route.params.parse(params);
      const parsedQuery =
        route.query === undefined ? undefined : route.query.parse(queryObject(url));
      const parsedBody =
        route.body === undefined ? undefined : route.body.parse(await readJson(request));

      const body = await route.run({
        params: parsedParams,
        query: parsedQuery,
        body: parsedBody,
        backend: services,
      });
      return jsonResponse(body, route.successStatus);
    } catch (error) {
      const status = toProblem(error, instance).status;
      if (status >= 500) {
        logger.error(
          { method: request.method, path: instance, status },
          "public API request failed",
        );
      }
      return problemResponse(error, instance);
    }
  };
}
