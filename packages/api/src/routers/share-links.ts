import {
  ShareLinksRepository,
  UserProfiles,
  aggregateReports,
  reportGroupBySchema,
  reportShareParamsSchema,
  resolveShareLinkToken,
  type ReportGroup,
  type ReportQuery,
  type ShareLink,
} from "@fairhour/db";
import { moneyToJson } from "@fairhour/money";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { assertDemoModeAllows } from "../demo-mode";
import { permittedProcedure } from "../permissions";
import { publicProcedure, router } from "../trpc";
import { reportGroupOutput } from "./reports";
import { compact, idInput, pageOutput, workspaceScope } from "./shared";

const reportFilterFields = {
  from: z.iso.date(),
  to: z.iso.date(),
  clientId: z.uuid().optional(),
  projectId: z.uuid().optional(),
  taskId: z.uuid().optional(),
  tagIds: z.array(z.uuid()).max(200).optional(),
  userId: z.string().min(1).optional(),
  billable: z.boolean().optional(),
};

function checkRange(
  value: { readonly from: string; readonly to: string },
  ctx: z.RefinementCtx,
): void {
  if (value.from > value.to) {
    ctx.addIssue({ code: "custom", path: ["from"], message: "from must not be after to" });
  }
}

/** Input of `shareLinks.create`: report filters, grouping and the link expiry. */
export const shareLinkCreateInput = z
  .object({
    ...reportFilterFields,
    groupBy: reportGroupBySchema,
    expiresAt: z.iso.datetime({ offset: true }),
  })
  .strict()
  .superRefine(checkRange);

/** Input of `shareLinks.list`: the revocation filter and cursor pagination. */
export const shareLinkListInput = z
  .object({
    limit: z.number().int().min(1).max(200).optional(),
    cursor: z.string().min(1).optional(),
    includeRevoked: z.boolean().optional(),
  })
  .strict()
  .optional();

/** Input of `shareLinks.resolve`: the signed token from the public URL. */
export const shareLinkResolveInput = z.object({ token: z.string().min(1).max(4096) }).strict();

/** A share link as the API returns it: never the signed token or its hash. */
export const shareLinkOutput = z.object({
  id: z.uuid(),
  workspaceId: z.uuid(),
  createdBy: z.string().min(1),
  kind: z.literal("report"),
  params: z.record(z.string(), z.unknown()),
  expiresAt: z.iso.datetime(),
  revokedAt: z.iso.datetime().nullable(),
  lastAccessedAt: z.iso.datetime().nullable(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});

/** Creation returns the row and the plain token, the only time the token is ever shown. */
export const shareLinkCreateOutput = z.object({
  shareLink: shareLinkOutput,
  token: z.string().min(1),
});

/** The public read-only report: only its filters and grouped data, never workspace metadata. */
export const shareLinkReportOutput = z.object({
  from: z.iso.date(),
  to: z.iso.date(),
  groupBy: reportGroupBySchema,
  groups: z.array(reportGroupOutput),
});

function toShareLinkDto(row: ShareLink): z.infer<typeof shareLinkOutput> {
  return shareLinkOutput.parse(row);
}

function toReportGroupDto(row: ReportGroup): z.infer<typeof reportGroupOutput> {
  return reportGroupOutput.parse({
    key: row.key,
    label: row.label,
    seconds: row.seconds.toString(),
    billableSeconds: row.billableSeconds.toString(),
    amounts: row.amounts.map((amount) => moneyToJson(amount)),
  });
}

function requireShareLinkSecret(ctx: { readonly shareLinkSecret?: string | undefined }): string {
  if (ctx.shareLinkSecret === undefined) {
    throw new TRPCError({
      code: "INTERNAL_SERVER_ERROR",
      message: "Share links are not configured",
    });
  }
  return ctx.shareLinkSecret;
}

/**
 * Signed, expiring, revocable read-only report share links. `create`, `list` and `revoke` are
 * workspace-scoped; `resolve` is public and returns only the report described by the link.
 */
export const shareLinksRouter = router({
  create: permittedProcedure("reports:read")
    .input(shareLinkCreateInput)
    .output(shareLinkCreateOutput)
    .mutation(async ({ ctx, input }) => {
      assertDemoModeAllows(ctx.demoMode, "Share link management");
      const secret = requireShareLinkSecret(ctx);
      const now = new Date().toISOString();
      if (Date.parse(input.expiresAt) <= Date.parse(now)) {
        throw new TRPCError({
          code: "BAD_REQUEST",
          message: "expiresAt must be in the future",
        });
      }
      const profile = await new UserProfiles(ctx.db).get(ctx.session.userId);
      const params = reportShareParamsSchema.parse({
        from: input.from,
        to: input.to,
        timeZone: profile.timeZone,
        groupBy: input.groupBy,
        ...(input.clientId === undefined ? {} : { clientId: input.clientId }),
        ...(input.projectId === undefined ? {} : { projectId: input.projectId }),
        ...(input.taskId === undefined ? {} : { taskId: input.taskId }),
        ...(input.tagIds === undefined ? {} : { tagIds: input.tagIds }),
        ...(input.userId === undefined ? {} : { userId: input.userId }),
        ...(input.billable === undefined ? {} : { billable: input.billable }),
      });
      const created = await workspaceScope(ctx)
        .repository(ShareLinksRepository)
        .create(
          {
            kind: "report",
            params: { ...params },
            expiresAt: new Date(input.expiresAt).toISOString(),
          },
          secret,
        );
      return { shareLink: toShareLinkDto(created.shareLink), token: created.token };
    }),

  list: permittedProcedure("reports:read")
    .input(shareLinkListInput)
    .output(pageOutput(shareLinkOutput))
    .query(async ({ ctx, input }) => {
      const page = await workspaceScope(ctx)
        .repository(ShareLinksRepository)
        .list(compact(input ?? {}));
      return { items: page.items.map((row) => toShareLinkDto(row)), nextCursor: page.nextCursor };
    }),

  revoke: permittedProcedure("reports:read")
    .input(idInput)
    .mutation(async ({ ctx, input }) => {
      assertDemoModeAllows(ctx.demoMode, "Share link management");
      await workspaceScope(ctx)
        .repository(ShareLinksRepository)
        .revoke(input.id, new Date().toISOString());
    }),

  resolve: publicProcedure
    .input(shareLinkResolveInput)
    .output(shareLinkReportOutput)
    .query(async ({ ctx, input }) => {
      const secret = requireShareLinkSecret(ctx);
      const shareLink = await resolveShareLinkToken(ctx.db, {
        token: input.token,
        secret,
        at: new Date().toISOString(),
      });
      if (shareLink === null) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "The share link is invalid, expired or has been revoked",
        });
      }
      const params = reportShareParamsSchema.parse(shareLink.params);
      const query: ReportQuery = {
        from: params.from,
        to: params.to,
        timeZone: params.timeZone,
        groupBy: params.groupBy,
        ...(params.clientId === undefined ? {} : { clientId: params.clientId }),
        ...(params.projectId === undefined ? {} : { projectId: params.projectId }),
        ...(params.taskId === undefined ? {} : { taskId: params.taskId }),
        ...(params.tagIds === undefined ? {} : { tagIds: params.tagIds }),
        ...(params.userId === undefined ? {} : { userId: params.userId }),
        ...(params.billable === undefined ? {} : { billable: params.billable }),
      };
      const groups = await aggregateReports(ctx.db, shareLink.workspaceId, query);
      return {
        from: params.from,
        to: params.to,
        groupBy: params.groupBy,
        groups: groups.map((row) => toReportGroupDto(row)),
      };
    }),
});
