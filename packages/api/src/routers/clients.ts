import { ClientsRepository, type Client } from "@fairhour/db";
import { assertCurrencyCode } from "@fairhour/money";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { permittedProcedure } from "../permissions";
import { clientCreateInput, clientOutput, clientUpdateInput } from "../schemas/clients";
import { router } from "../trpc";
import {
  compact,
  idInput,
  listInputFields,
  pageOutput,
  toDecimalDto,
  toMoneyDto,
  workspaceScope,
} from "./catalog";

export { clientCreateInput, clientOutput, clientUpdateInput };

/** Input of `clients.list`: the archive filter, search and cursor pagination. */
export const clientListInput = z
  .object({ ...listInputFields, query: z.string().optional() })
  .strict()
  .optional();

function toClientDto(row: Client): z.infer<typeof clientOutput> {
  return clientOutput.parse({
    ...row,
    currency: assertCurrencyCode(row.currency),
    fixedAmount: toMoneyDto(row.fixedAmount),
    hoursPerDay: toDecimalDto(row.hoursPerDay),
    halfDayMaxHours: toDecimalDto(row.halfDayMaxHours),
  });
}

/** Client CRUD, archived listing and archival for the selected workspace. */
export const clientsRouter = router({
  list: permittedProcedure("workspace:read")
    .input(clientListInput)
    .output(pageOutput(clientOutput))
    .query(async ({ ctx, input }) => {
      const page = await workspaceScope(ctx)
        .repository(ClientsRepository)
        .list(compact(input ?? {}));
      return { items: page.items.map((row) => toClientDto(row)), nextCursor: page.nextCursor };
    }),

  get: permittedProcedure("workspace:read")
    .input(idInput)
    .output(clientOutput)
    .query(async ({ ctx, input }) => {
      const client = await workspaceScope(ctx).repository(ClientsRepository).get(input.id);
      if (client === null) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: `Client ${input.id} was not found in this workspace`,
        });
      }
      return toClientDto(client);
    }),

  create: permittedProcedure("projects:manage")
    .input(clientCreateInput)
    .output(clientOutput)
    .mutation(async ({ ctx, input }) => {
      const client = await workspaceScope(ctx).repository(ClientsRepository).create(input);
      return toClientDto(client);
    }),

  update: permittedProcedure("projects:manage")
    .input(clientUpdateInput)
    .output(clientOutput)
    .mutation(async ({ ctx, input }) => {
      const { id, ...patch } = input;
      const client = await workspaceScope(ctx)
        .repository(ClientsRepository)
        .update(id, compact(patch));
      return toClientDto(client);
    }),

  archive: permittedProcedure("projects:manage")
    .input(idInput)
    .output(clientOutput)
    .mutation(async ({ ctx, input }) => {
      const client = await workspaceScope(ctx).repository(ClientsRepository).archive(input.id);
      return toClientDto(client);
    }),

  restore: permittedProcedure("projects:manage")
    .input(idInput)
    .output(clientOutput)
    .mutation(async ({ ctx, input }) => {
      const client = await workspaceScope(ctx).repository(ClientsRepository).restore(input.id);
      return toClientDto(client);
    }),

  delete: permittedProcedure("projects:manage")
    .input(idInput)
    .mutation(async ({ ctx, input }) => {
      await workspaceScope(ctx).repository(ClientsRepository).delete(input.id);
    }),
});
