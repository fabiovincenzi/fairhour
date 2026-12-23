/**
 * `@fairhour/db`: PostgreSQL access through Drizzle ORM and postgres.js, the validated environment
 * and the forward-only migration runner. Domain tables and repositories arrive with DATA-002.
 */
export * from "./auth.ts";
export * from "./client.ts";
export * from "./env.ts";
export * from "./migrate.ts";
export * from "./repositories/index.ts";
export { demoModeSchema } from "./seed/demo/mode.ts";
