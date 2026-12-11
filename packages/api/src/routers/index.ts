import { createCallerFactory, healthProcedure, router } from "../trpc";
import { clientsRouter } from "./clients";
import { projectsRouter } from "./projects";
import { tagsRouter } from "./tags";
import { tasksRouter } from "./tasks";
import { taxPacksRouter } from "./tax-packs";
import { webhooksRouter } from "../webhooks/router";

export * from "./clients";
export * from "./projects";
export * from "./tags";
export * from "./tasks";

/**
 * The API root router. Add one property per domain router here; never reorder the existing ones
 * (AGENTS.md §4).
 */
export const appRouter = router({
  health: healthProcedure,
  taxPacks: taxPacksRouter,
  clients: clientsRouter,
  projects: projectsRouter,
  tasks: tasksRouter,
  tags: tagsRouter,
  webhooks: webhooksRouter,
});

export type AppRouter = typeof appRouter;

/** Build a caller for the full root router (the web server and tests use it). */
export const createCaller = createCallerFactory(appRouter);
