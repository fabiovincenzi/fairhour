import { initTRPC, TRPCError } from "@trpc/server";
import type { Context } from "./context";
import { toTRPCError } from "./errors";

/**
 * tRPC root for the app API. No transformer is configured on purpose: money and other `bigint`
 * values are encoded explicitly at the router boundary (see `@fairhour/money`).
 */
const t = initTRPC.context<Context>().create();

export const router = t.router;
export const middleware = t.middleware;
export const mergeRouters = t.mergeRouters;

/**
 * Runs before every procedure and turns domain exceptions into `TRPCError`s. tRPC reports a
 * downstream failure as `{ ok: false, error }` instead of rejecting `next()`, so both paths are
 * handled.
 */
const mapErrors = middleware(async ({ next }) => {
  const result = await next().catch((error: unknown) => {
    throw toTRPCError(error);
  });
  if (!result.ok) throw toTRPCError(result.error);
  return result;
});

/** Anyone, signed in or not (health checks, public share links). */
export const publicProcedure = t.procedure.use(mapErrors);

/**
 * Requires a session. Downstream middleware and resolvers see `ctx.session` narrowed to
 * non-null.
 */
export const authedProcedure = publicProcedure.use(({ ctx, next }) => {
  if (ctx.session === null) {
    throw new TRPCError({ code: "UNAUTHORIZED", message: "Authentication required" });
  }
  return next({ ctx: { ...ctx, session: ctx.session } });
});

/**
 * Requires a session and a selected workspace. Tenant-scoped routers are built on this; DATA-008
 * adds the role check on top.
 */
export const workspaceProcedure = authedProcedure.use(({ ctx, next }) => {
  if (ctx.workspace === null) {
    throw new TRPCError({ code: "FORBIDDEN", message: "No workspace selected" });
  }
  return next({ ctx: { ...ctx, workspace: ctx.workspace } });
});

/** Liveness probe: proves the API is reachable and the context was built. */
export const healthProcedure = publicProcedure.query(() => ({ status: "ok" }) as const);

/** The root router. Domain routers are added here as their backlog items land. */
export const appRouter = router({ health: healthProcedure });

export type AppRouter = typeof appRouter;

/** Build a caller for `appRouter` (used by the web server and by tests). */
export const createCallerFactory = t.createCallerFactory;
export const createCaller = t.createCallerFactory(appRouter);
