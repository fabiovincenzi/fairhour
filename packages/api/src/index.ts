/**
 * `@fairhour/api`: the tRPC root, request context, procedure builders, domain-error mapping, the
 * pino logger, telemetry hooks, health checks, the environment schema and the Better Auth-based
 * authentication layer. Domain routers live in `./routers` as they land.
 */
export * from "./auth";
export * from "./context";
export * from "./env";
export * from "./errors";
export * from "./gdpr";
export * from "./health";
export * from "./logger";
export * from "./permissions";
export * from "./routers";
export * from "./telemetry";
export * from "./trpc";
