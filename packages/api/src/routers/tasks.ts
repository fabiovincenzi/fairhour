import { TasksRepository, type Task } from "@fairhour/db";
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

const estimateSecondsInput = z
  .union([
    z.string().regex(/^\d+$/, "Expected a whole number of seconds"),
    z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
  ])
  .transform((value) => BigInt(value))
  .nullable();

const taskFields = {
  projectId: z.uuid(),
  name: z.string().min(1).max(120),
  description: z.string().nullable(),
  estimateSeconds: estimateSecondsInput,
  isBillable: z.boolean(),
  position: z.number().int(),
};

/** Input of `tasks.list`: the project and archive filters, search and cursor pagination. */
export const taskListInput = z
  .object({ ...listInputFields, projectId: z.uuid().optional(), query: z.string().optional() })
  .strict()
  .optional();

/** Input of `tasks.create`; `estimateSeconds` arrives as an integer string or number. */
export const taskCreateInput = z.object(taskFields).strict();

const taskPatchFields = z.object(taskFields).strict().partial();

/** Input of `tasks.update`: the row id plus the fields to change. */
export const taskUpdateInput = z.object({ id: z.uuid() }).extend(taskPatchFields.shape).strict();

/** A task as the API returns it: `estimateSeconds` is a string, never a `bigint`. */
export const taskOutput = z.object({
  id: z.uuid(),
  workspaceId: z.uuid(),
  ...taskFields,
  estimateSeconds: z.string().regex(/^\d+$/).nullable(),
  ...auditDtoFields,
  ...archiveDtoFields,
});

function toTaskDto(row: Task): z.infer<typeof taskOutput> {
  return taskOutput.parse({
    ...row,
    estimateSeconds: row.estimateSeconds === null ? null : row.estimateSeconds.toString(),
  });
}

/** Task CRUD, archived listing and archival for the selected workspace. */
export const tasksRouter = router({
  list: permittedProcedure("workspace:read")
    .input(taskListInput)
    .output(pageOutput(taskOutput))
    .query(async ({ ctx, input }) => {
      const page = await workspaceScope(ctx)
        .repository(TasksRepository)
        .list(compact(input ?? {}));
      return { items: page.items.map((row) => toTaskDto(row)), nextCursor: page.nextCursor };
    }),

  get: permittedProcedure("workspace:read")
    .input(idInput)
    .output(taskOutput)
    .query(async ({ ctx, input }) => {
      const task = await workspaceScope(ctx).repository(TasksRepository).get(input.id);
      if (task === null) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: `Task ${input.id} was not found in this workspace`,
        });
      }
      return toTaskDto(task);
    }),

  create: permittedProcedure("projects:manage")
    .input(taskCreateInput)
    .output(taskOutput)
    .mutation(async ({ ctx, input }) => {
      const task = await workspaceScope(ctx).repository(TasksRepository).create(input);
      return toTaskDto(task);
    }),

  update: permittedProcedure("projects:manage")
    .input(taskUpdateInput)
    .output(taskOutput)
    .mutation(async ({ ctx, input }) => {
      const { id, ...patch } = input;
      const task = await workspaceScope(ctx).repository(TasksRepository).update(id, compact(patch));
      return toTaskDto(task);
    }),

  archive: permittedProcedure("projects:manage")
    .input(idInput)
    .output(taskOutput)
    .mutation(async ({ ctx, input }) => {
      const task = await workspaceScope(ctx).repository(TasksRepository).archive(input.id);
      return toTaskDto(task);
    }),

  restore: permittedProcedure("projects:manage")
    .input(idInput)
    .output(taskOutput)
    .mutation(async ({ ctx, input }) => {
      const task = await workspaceScope(ctx).repository(TasksRepository).restore(input.id);
      return toTaskDto(task);
    }),

  delete: permittedProcedure("projects:manage")
    .input(idInput)
    .mutation(async ({ ctx, input }) => {
      await workspaceScope(ctx).repository(TasksRepository).delete(input.id);
    }),
});
