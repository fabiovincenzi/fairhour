/**
 * `@fairhour/api`: the tRPC root, request context, procedure builders, domain-error mapping, the
 * pino logger, telemetry hooks, health checks, the environment schema, the Better Auth-based
 * authentication layer and rate limiting. Domain routers live in `./routers` as they land.
 */
export * from "./auth";
export * from "./context";
export * from "./demo-mode";
export * from "./env";
export * from "./errors";
export * from "./gdpr";
export * from "./health";
export * from "./logger";
export * from "./permissions";
export * from "./rate-limit";
export * from "./rest";
export * from "./routers";
export * from "./telemetry";
export * from "./trpc";
export * from "./webhooks";
