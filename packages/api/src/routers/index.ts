import { createGdprRouter } from "../gdpr/router";
import { createCallerFactory, healthProcedure, router } from "../trpc";
import { apiTokensRouter } from "./api-tokens";
import { budgetsRouter } from "./budgets";
import { clientsRouter } from "./clients";
import { entriesRouter } from "./entries";
import { expensesRouter } from "./expenses";
import { invoicesRouter } from "./invoices";
import { projectsRouter } from "./projects";
import { ratesRouter } from "./rates";
import { reportsRouter } from "./reports";
import { shareLinksRouter } from "./share-links";
import { tagsRouter } from "./tags";
import { tasksRouter } from "./tasks";
import { taxPacksRouter } from "./tax-packs";
import { taxProfilesRouter } from "./tax-profiles";
import { timerRouter } from "./timer";
import { webhooksRouter } from "../webhooks/router";

export * from "./api-tokens";
export * from "./clients";
export * from "./projects";
export * from "./tags";
export * from "./tasks";
export * from "./entries";
export * from "./timer";
export * from "./reports";
export * from "./invoices";
export * from "./tax-profiles";

/**
 * The API root router. Add one property per domain router here; never reorder the existing ones
 * (AGENTS.md §4).
 */
export const appRouter = router({
  health: healthProcedure,
  taxPacks: taxPacksRouter,
  taxProfiles: taxProfilesRouter,
  gdpr: createGdprRouter(),
  clients: clientsRouter,
  projects: projectsRouter,
  tasks: tasksRouter,
  tags: tagsRouter,
  webhooks: webhooksRouter,
  apiTokens: apiTokensRouter,
  rates: ratesRouter,
  budgets: budgetsRouter,
  expenses: expensesRouter,
  entries: entriesRouter,
  timer: timerRouter,
  reports: reportsRouter,
  invoices: invoicesRouter,
  shareLinks: shareLinksRouter,
});

export type AppRouter = typeof appRouter;

/** Build a caller for the full root router (the web server and tests use it). */
export const createCaller = createCallerFactory(appRouter);
