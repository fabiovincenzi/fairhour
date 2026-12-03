import { TRPCError } from "@trpc/server";
import { authedProcedure, router } from "../trpc";
import { deleteAccountRequestSchema } from "./types";
import type { GdprService } from "./service";

/**
 * Account-wide GDPR endpoints. Both act on the session's user id only, so the input can never
 * name another account. `exportData` returns the versioned document; `deleteAccount` requires an
 * explicit confirmation because it is irreversible.
 *
 * The wiring layer mounts it with the database-backed store:
 *
 * ```ts
 * const gdpr = createGdprRouter(createGdprService({ store }));
 * ```
 */
export function createGdprRouter(service: GdprService) {
  return router({
    exportData: authedProcedure.query(async ({ ctx }) => {
      const document = await service.exportData(ctx.session.userId);
      if (document === null) {
        throw new TRPCError({ code: "NOT_FOUND", message: "Account not found" });
      }
      return document;
    }),

    deleteAccount: authedProcedure
      .input(deleteAccountRequestSchema)
      .mutation(async ({ ctx, input }) => {
        const result = await service.deleteAccount(ctx.session.userId, input);
        if (result === null) {
          throw new TRPCError({ code: "NOT_FOUND", message: "Account not found" });
        }
        return result;
      }),
  });
}

export type GdprRouter = ReturnType<typeof createGdprRouter>;
