import { TagsRepository, type Tag } from "@fairhour/db";
import { TRPCError } from "@trpc/server";
import { z } from "zod";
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
} from "./catalog";

const tagFields = {
  name: z.string().min(1).max(64),
  color: z.string().nullable(),
};

/** Input of `tags.list`: the archive filter, search and cursor pagination. */
export const tagListInput = z
  .object({ ...listInputFields, query: z.string().optional() })
  .strict()
  .optional();

/** Input of `tags.create`. */
export const tagCreateInput = z.object(tagFields).strict();

const tagPatchFields = z.object(tagFields).strict().partial();

/** Input of `tags.update`: the row id plus the fields to change. */
export const tagUpdateInput = z.object({ id: z.uuid() }).extend(tagPatchFields.shape).strict();

/** A tag as the API returns it. */
export const tagOutput = z.object({
  id: z.uuid(),
  workspaceId: z.uuid(),
  ...tagFields,
  ...auditDtoFields,
  ...archiveDtoFields,
});

function toTagDto(row: Tag): z.infer<typeof tagOutput> {
  return tagOutput.parse(row);
}

/** Tag CRUD, archived listing and archival for the selected workspace. */
export const tagsRouter = router({
  list: permittedProcedure("workspace:read")
    .input(tagListInput)
    .output(pageOutput(tagOutput))
    .query(async ({ ctx, input }) => {
      const page = await workspaceScope(ctx)
        .repository(TagsRepository)
        .list(compact(input ?? {}));
      return { items: page.items.map((row) => toTagDto(row)), nextCursor: page.nextCursor };
    }),

  get: permittedProcedure("workspace:read")
    .input(idInput)
    .output(tagOutput)
    .query(async ({ ctx, input }) => {
      const tag = await workspaceScope(ctx).repository(TagsRepository).get(input.id);
      if (tag === null) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: `Tag ${input.id} was not found in this workspace`,
        });
      }
      return toTagDto(tag);
    }),

  create: permittedProcedure("projects:manage")
    .input(tagCreateInput)
    .output(tagOutput)
    .mutation(async ({ ctx, input }) => {
      const tag = await workspaceScope(ctx).repository(TagsRepository).create(input);
      return toTagDto(tag);
    }),

  update: permittedProcedure("projects:manage")
    .input(tagUpdateInput)
    .output(tagOutput)
    .mutation(async ({ ctx, input }) => {
      const { id, ...patch } = input;
      const tag = await workspaceScope(ctx).repository(TagsRepository).update(id, compact(patch));
      return toTagDto(tag);
    }),

  archive: permittedProcedure("projects:manage")
    .input(idInput)
    .output(tagOutput)
    .mutation(async ({ ctx, input }) => {
      const tag = await workspaceScope(ctx).repository(TagsRepository).archive(input.id);
      return toTagDto(tag);
    }),

  restore: permittedProcedure("projects:manage")
    .input(idInput)
    .output(tagOutput)
    .mutation(async ({ ctx, input }) => {
      const tag = await workspaceScope(ctx).repository(TagsRepository).restore(input.id);
      return toTagDto(tag);
    }),

  delete: permittedProcedure("projects:manage")
    .input(idInput)
    .mutation(async ({ ctx, input }) => {
      await workspaceScope(ctx).repository(TagsRepository).delete(input.id);
    }),
});
