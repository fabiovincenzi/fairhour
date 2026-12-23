import { TimeEntriesRepository, timeEntrySourceSchema } from "@fairhour/db";
import { z } from "zod";
import { permittedProcedure } from "../permissions";
import { router } from "../trpc";
import { entryMutationOutput, entryOutput, entryOverlapWarnings, toEntryDto } from "./entries";
import { workspaceScope } from "./shared";

const instantSchema = z.iso.datetime({ offset: true });

const timerStartFields = {
  startedAt: instantSchema.optional(),
  projectId: z.uuid().nullable().default(null),
  taskId: z.uuid().nullable().default(null),
  description: z.string().max(1000).default(""),
  billable: z.boolean().default(true),
  tagIds: z.array(z.uuid()).default([]),
  source: timeEntrySourceSchema.default("web"),
};

/** Input of `timer.start`: the running entry to create, plus an optional injected clock. */
export const timerStartInput = z
  .object(timerStartFields)
  .strict()
  .superRefine((value, ctx) => {
    if (value.taskId !== null && value.projectId === null) {
      ctx.addIssue({
        code: "custom",
        path: ["taskId"],
        message: "A task entry requires a project",
      });
    }
  });

/** Input of `timer.stop`: when to stop and, optionally, which running entry to stop. */
export const timerStopInput = z
  .object({
    endedAt: instantSchema.optional(),
    entryId: z.uuid().optional(),
  })
  .strict();

/** The running timer and its start/stop transitions for the signed-in user. */
export const timerRouter = router({
  current: permittedProcedure("workspace:read")
    .output(entryOutput.nullable())
    .query(async ({ ctx }) => {
      const entry = await workspaceScope(ctx).repository(TimeEntriesRepository).current();
      return entry === null ? null : toEntryDto(entry);
    }),

  start: permittedProcedure("time:track")
    .input(timerStartInput)
    .output(entryMutationOutput)
    .mutation(async ({ ctx, input }) => {
      const scope = workspaceScope(ctx);
      const entry = await scope.repository(TimeEntriesRepository).start({
        startedAt: input.startedAt ?? new Date().toISOString(),
        projectId: input.projectId,
        taskId: input.taskId,
        description: input.description,
        billable: input.billable,
        tagIds: input.tagIds,
        source: input.source,
      });
      const warnings = await entryOverlapWarnings(scope, [entry], new Date().toISOString());
      return { entry: toEntryDto(entry), warnings };
    }),

  stop: permittedProcedure("time:track")
    .input(timerStopInput)
    .output(entryMutationOutput)
    .mutation(async ({ ctx, input }) => {
      const scope = workspaceScope(ctx);
      const endedAt = input.endedAt ?? new Date().toISOString();
      const entry = await scope.repository(TimeEntriesRepository).stop({
        endedAt,
        ...(input.entryId === undefined ? {} : { entryId: input.entryId }),
      });
      const warnings = await entryOverlapWarnings(scope, [entry], new Date().toISOString());
      return { entry: toEntryDto(entry), warnings };
    }),
});
