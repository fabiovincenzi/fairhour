import { createGdprRouter } from "../gdpr/router";
import { createCallerFactory, healthProcedure, router } from "../trpc";
import { taxPacksRouter } from "./tax-packs";

/**
 * The API root router. Add one property per domain router here; never reorder the existing ones
 * (AGENTS.md §4).
 */
export const appRouter = router({
  health: healthProcedure,
  taxPacks: taxPacksRouter,
  gdpr: createGdprRouter(),
});

export type AppRouter = typeof appRouter;

/** Build a caller for the full root router (the web server and tests use it). */
export const createCaller = createCallerFactory(appRouter);
