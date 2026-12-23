import { TRPCError } from "@trpc/server";
import { assertDemoModeAllows } from "../demo-mode";
import { authedProcedure, router } from "../trpc";
import { deleteAccountRequestSchema } from "./types";

/**
 * Account-wide GDPR endpoints. Both act on the session's user id only, so the input can never
 * name another account. `exportData` returns the versioned document; `deleteAccount` requires an
 * explicit confirmation because it is irreversible. The app wires the database-backed service
 * into the request context, so `appRouter` can mount this router without a database dependency.
 */
export function createGdprRouter() {
  return router({
    exportData: authedProcedure.query(async ({ ctx }) => {
      const service = ctx.gdprService;
      if (service === undefined) {
        throw new TRPCError({
          code: "INTERNAL_SERVER_ERROR",
          message: "GDPR service is not configured",
        });
      }
      const document = await service.exportData(ctx.session.userId);
      if (document === null) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Account not found" });
      }
      return document;
    }),

    deleteAccount: authedProcedure
      .input(deleteAccountRequestSchema)
      .mutation(async ({ ctx, input }) => {
        assertDemoModeAllows(ctx.demoMode, "Account deletion");
        const service = ctx.gdprService;
        if (service === undefined) {
          throw new TRPCError({
            code: "INTERNAL_SERVER_ERROR",
            message: "GDPR service is not configured",
          });
        }
        const result = await service.deleteAccount(ctx.session.userId, input);
        if (result === null) {
          throw new TRPCError({ code: "NOT_FOUND", message: "Account not found" });
        }
        return result;
      }),
  });
}

export type GdprRouter = ReturnType<typeof createGdprRouter>;
