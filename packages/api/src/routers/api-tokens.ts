import { ApiTokensRepository, apiTokenScopeSchema, type ApiToken } from "@fairhour/db";
import { z } from "zod";
import { assertDemoModeAllows } from "../demo-mode";
import { router, workspaceProcedure } from "../trpc";
import { compact, idInput, pageOutput, workspaceScope } from "./catalog";

/** Input of `apiTokens.list`: the revocation filter and cursor pagination. */
export const apiTokenListInput = z
  .object({
    limit: z.number().int().min(1).max(200).optional(),
    cursor: z.string().min(1).optional(),
    includeRevoked: z.boolean().optional(),
  })
  .strict()
  .optional();

/** Input of `apiTokens.create`; the scopes and optional expiry of the new token. */
export const apiTokenCreateInput = z
  .object({
    name: z.string().trim().min(1).max(120),
    scopes: z
      .array(apiTokenScopeSchema)
      .min(1)
      .max(2)
      .refine((scopes) => new Set(scopes).size === scopes.length, {
        message: "A token scope may only appear once",
      }),
    expiresAt: z.iso.datetime().nullable().optional(),
  })
  .strict();

/** A personal access token as the API returns it: never the token or its hash. */
export const apiTokenOutput = z.object({
  id: z.uuid(),
  workspaceId: z.uuid(),
  userId: z.string().min(1),
  name: z.string(),
  tokenPrefix: z.string(),
  scopes: z.array(apiTokenScopeSchema),
  expiresAt: z.iso.datetime().nullable(),
  lastUsedAt: z.iso.datetime().nullable(),
  revokedAt: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

/** Creation returns the row and the plain token, the only time the token is ever shown. */
export const apiTokenCreateOutput = z.object({
  apiToken: apiTokenOutput,
  token: z.string().min(1),
});

function toApiTokenDto(row: ApiToken): z.infer<typeof apiTokenOutput> {
  return apiTokenOutput.parse(row);
}

/** Personal access tokens of the signed-in user in the selected workspace. */
export const apiTokensRouter = router({
  list: workspaceProcedure
    .input(apiTokenListInput)
    .output(pageOutput(apiTokenOutput))
    .query(async ({ ctx, input }) => {
      const page = await workspaceScope(ctx)
        .repository(ApiTokensRepository)
        .list(compact(input ?? {}));
      return { items: page.items.map((row) => toApiTokenDto(row)), nextCursor: page.nextCursor };
    }),

  create: workspaceProcedure
    .input(apiTokenCreateInput)
    .output(apiTokenCreateOutput)
    .mutation(async ({ ctx, input }) => {
      assertDemoModeAllows(ctx.demoMode, "API token management");
      const created = await workspaceScope(ctx)
        .repository(ApiTokensRepository)
        .create(compact(input));
      return { apiToken: toApiTokenDto(created.apiToken), token: created.token };
    }),

  revoke: workspaceProcedure.input(idInput).mutation(async ({ ctx, input }) => {
    assertDemoModeAllows(ctx.demoMode, "API token management");
    await workspaceScope(ctx)
      .repository(ApiTokensRepository)
      .revoke(input.id, new Date().toISOString());
  }),
});
