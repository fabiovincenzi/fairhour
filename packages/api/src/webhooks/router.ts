import {
  WebhooksRepository,
  webhookDeliveryStatusSchema,
  webhookEventsSchema,
  webhookUrlSchema,
  type Webhook,
  type WebhookDelivery,
} from "@fairhour/db";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { assertDemoModeAllows } from "../demo-mode";
import { permittedProcedure } from "../permissions";
import { router } from "../trpc";
import {
  archiveDtoFields,
  auditDtoFields,
  compact,
  idInput,
  listInputFields,
  pageOutput,
  workspaceScope,
} from "../routers/catalog";
import { assertSafeWebhookUrl, UnsafeWebhookUrlError } from "./ssrf.ts";

const webhookFields = {
  name: z.string().trim().min(1).max(120).nullable(),
  url: webhookUrlSchema,
  events: webhookEventsSchema,
  active: z.boolean(),
};

/** Input of `webhooks.list`: archived rows are hidden unless requested. */
export const webhookListInput = z.object(listInputFields).strict().optional();

/** Input of `webhooks.create`; the repository generates the signing secret. */
export const webhookCreateInput = z
  .object({
    name: webhookFields.name.optional(),
    url: webhookFields.url,
    events: webhookFields.events,
    active: webhookFields.active.optional(),
  })
  .strict();

const webhookPatchFields = z.object(webhookFields).strict().partial();

/** Input of `webhooks.update`: the row id plus the fields to change. */
export const webhookUpdateInput = z
  .object({ id: z.uuid() })
  .extend(webhookPatchFields.shape)
  .strict();

/** Input of `webhooks.deliveries`: the webhook id and cursor pagination. */
export const webhookDeliveriesInput = z.object({ id: z.uuid(), ...listInputFields }).strict();

/** A webhook as the API returns it; the signing secret is never included. */
export const webhookOutput = z.object({
  id: z.uuid(),
  workspaceId: z.uuid(),
  name: z.string().nullable(),
  url: z.string(),
  events: z.array(z.string()),
  active: z.boolean(),
  ...auditDtoFields,
  ...archiveDtoFields,
});

/** A webhook delivery log entry. */
export const webhookDeliveryOutput = z.object({
  id: z.uuid(),
  workspaceId: z.uuid(),
  webhookId: z.uuid(),
  event: z.string(),
  payload: z.record(z.string(), z.unknown()),
  status: webhookDeliveryStatusSchema,
  attempts: z.number().int().nonnegative(),
  nextAttemptAt: z.iso.datetime().nullable(),
  lastAttemptAt: z.iso.datetime().nullable(),
  responseStatus: z.number().int().nullable(),
  responseExcerpt: z.string().nullable(),
  lastError: z.string().nullable(),
  createdAt: z.iso.datetime(),
  deliveredAt: z.iso.datetime().nullable(),
});

/** Creation and rotation return the signing secret exactly once. */
export const webhookSecretOutput = z.object({
  webhook: webhookOutput,
  secret: z.string().min(1),
});

function toWebhookDto(row: Webhook): z.infer<typeof webhookOutput> {
  return webhookOutput.parse(row);
}

function toDeliveryDto(row: WebhookDelivery): z.infer<typeof webhookDeliveryOutput> {
  return webhookDeliveryOutput.parse(row);
}

async function validateUrl(url: string): Promise<void> {
  try {
    await assertSafeWebhookUrl(url);
  } catch (error) {
    if (error instanceof UnsafeWebhookUrlError) {
      throw new TRPCError({ code: "BAD_REQUEST", message: error.message });
    }
    throw error;
  }
}

/** Webhook settings, secret rotation and the delivery log for the selected workspace. */
export const webhooksRouter = router({
  list: permittedProcedure("workspace:update")
    .input(webhookListInput)
    .output(pageOutput(webhookOutput))
    .query(async ({ ctx, input }) => {
      const page = await workspaceScope(ctx)
        .repository(WebhooksRepository)
        .list(compact(input ?? {}));
      return { items: page.items.map((row) => toWebhookDto(row)), nextCursor: page.nextCursor };
    }),

  get: permittedProcedure("workspace:update")
    .input(idInput)
    .output(webhookOutput)
    .query(async ({ ctx, input }) => {
      const webhook = await workspaceScope(ctx).repository(WebhooksRepository).get(input.id);
      if (webhook === null) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: `Webhook ${input.id} was not found in this workspace`,
        });
      }
      return toWebhookDto(webhook);
    }),

  create: permittedProcedure("workspace:update")
    .input(webhookCreateInput)
    .output(webhookSecretOutput)
    .mutation(async ({ ctx, input }) => {
      assertDemoModeAllows(ctx.demoMode, "Webhook management");
      await validateUrl(input.url);
      const created = await workspaceScope(ctx)
        .repository(WebhooksRepository)
        .create(compact(input));
      return { webhook: toWebhookDto(created.webhook), secret: created.secret };
    }),

  update: permittedProcedure("workspace:update")
    .input(webhookUpdateInput)
    .output(webhookOutput)
    .mutation(async ({ ctx, input }) => {
      assertDemoModeAllows(ctx.demoMode, "Webhook management");
      const { id, ...patch } = input;
      if (patch.url !== undefined) await validateUrl(patch.url);
      const webhook = await workspaceScope(ctx)
        .repository(WebhooksRepository)
        .update(id, compact(patch));
      return toWebhookDto(webhook);
    }),

  archive: permittedProcedure("workspace:update")
    .input(idInput)
    .output(webhookOutput)
    .mutation(async ({ ctx, input }) => {
      assertDemoModeAllows(ctx.demoMode, "Webhook management");
      const webhook = await workspaceScope(ctx).repository(WebhooksRepository).archive(input.id);
      return toWebhookDto(webhook);
    }),

  rotateSecret: permittedProcedure("workspace:update")
    .input(idInput)
    .output(webhookSecretOutput)
    .mutation(async ({ ctx, input }) => {
      assertDemoModeAllows(ctx.demoMode, "Webhook management");
      const rotated = await workspaceScope(ctx)
        .repository(WebhooksRepository)
        .rotateSecret(input.id);
      return { webhook: toWebhookDto(rotated.webhook), secret: rotated.secret };
    }),

  deliveries: permittedProcedure("workspace:update")
    .input(webhookDeliveriesInput)
    .output(pageOutput(webhookDeliveryOutput))
    .query(async ({ ctx, input }) => {
      const { id, ...options } = input;
      const page = await workspaceScope(ctx)
        .repository(WebhooksRepository)
        .listDeliveries(id, compact(options));
      return {
        items: page.items.map((row) => toDeliveryDto(row)),
        nextCursor: page.nextCursor,
      };
    }),
});
