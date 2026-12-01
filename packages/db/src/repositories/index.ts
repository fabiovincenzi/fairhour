/**
 * Workspace-scoped repository foundation. Aggregate repositories are created through
 * `forWorkspace` and extend `WorkspaceRepository`; the Drizzle tables themselves stay internal to
 * `@fairhour/db`.
 */
export * from "./base.ts";
export * from "./budgets.ts";
export * from "./context.ts";
export * from "./errors.ts";
export * from "./expenses.ts";
export * from "./rates.ts";
