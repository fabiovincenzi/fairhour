/**
 * The public REST API: route table, zod-derived OpenAPI 3.1 document, RFC 9457 problem responses
 * and the handler that dispatches `/api/v1/**`. The web app wires the workspace-scoped backend.
 */
export { createRestHandler, type RestHandler, type RestHandlerOptions } from "./handler";
export { API_PREFIX, buildOpenApiDocument, zodToJsonSchema } from "./openapi";
export {
  HttpProblem,
  PROBLEM_CONTENT_TYPE,
  PROBLEM_TYPES,
  httpProblem,
  jsonPointer,
  problemResponse,
  toProblem,
  type ProblemDetails,
  type ProblemIssue,
  type ProblemType,
} from "./problem";
export {
  DEFAULT_PAGE_SIZE,
  MAX_PAGE_SIZE,
  decodeCursor,
  encodeCursor,
  toJsonValue,
  toPageDto,
  type PageDto,
} from "./serialize";
export {
  restRoutes,
  type HttpMethod,
  type RestBackend,
  type RestBackendContext,
  type RestBackendFactory,
  type ResourceStore,
  type RouteDefinition,
  type RouteExecution,
} from "./routes";
