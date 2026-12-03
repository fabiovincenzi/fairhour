import { createCallerFactory, healthProcedure, router } from "../trpc";
import { budgetsRouter } from "./budgets";
import { expensesRouter } from "./expenses";
import { ratesRouter } from "./rates";
import { taxPacksRouter } from "./tax-packs";

/**
 * The API root router. Add one property per domain router here; never reorder the existing ones
 * (AGENTS.md §4).
 */
export const appRouter = router({
  health: healthProcedure,
  taxPacks: taxPacksRouter,
  rates: ratesRouter,
  budgets: budgetsRouter,
  expenses: expensesRouter,
});

export type AppRouter = typeof appRouter;

/** Build a caller for the full root router (the web server and tests use it). */
export const createCaller = createCallerFactory(appRouter);
