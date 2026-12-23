"use client";

import {
  Badge,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  EmptyState,
} from "@fairhour/ui";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useRef, useState } from "react";

import { formatSecondsAsHours, rateUnitForProject } from "./format";
import { RateForm } from "./rate-form";
import { RateStatus } from "./rate-status";
import { TaskForm } from "./task-form";
import type { ProjectDto, RateDto, TaskDto, TaskPayload } from "./types";
import { taskDtoToPayload } from "./validation";
import { UndoNotice } from "./undo-notice";
import { CardListSkeleton } from "@/components/loading-skeletons";
import { useTRPC } from "@/lib/trpc/client";
import { TrpcErrorToasts } from "@/lib/trpc/error-toast";

type TaskDialogState =
  { readonly mode: "create" } | { readonly mode: "edit"; readonly task: TaskDto };

type TaskUndoState =
  | { readonly kind: "archived"; readonly task: TaskDto }
  | { readonly kind: "deleted"; readonly task: TaskDto };

export interface TaskSectionProps {
  readonly project: ProjectDto;
  readonly tasks: readonly TaskDto[];
  readonly rates: readonly RateDto[];
  readonly loading: boolean;
  readonly includeArchived: boolean;
  readonly onIncludeArchivedChange: (value: boolean) => void;
  readonly onInvalidate: () => Promise<void>;
}

/** Tasks of one project, including their rate overrides and undoable archive/delete. */
export function TaskSection({
  project,
  tasks,
  rates,
  loading,
  includeArchived,
  onIncludeArchivedChange,
  onInvalidate,
}: TaskSectionProps) {
  const t = useTranslations("projects");
  const trpc = useTRPC();
  const queryClient = useQueryClient();

  const [dialog, setDialog] = useState<TaskDialogState | null>(null);
  const [rateTaskId, setRateTaskId] = useState<string | null>(null);
  const [undo, setUndo] = useState<TaskUndoState | null>(null);
  const pendingDelete = useRef<TaskDto | null>(null);

  async function refresh(): Promise<void> {
    await Promise.all([
      onInvalidate(),
      queryClient.invalidateQueries({ queryKey: trpc.tasks.pathKey() }),
      queryClient.invalidateQueries({ queryKey: trpc.rates.pathKey() }),
    ]);
  }

  const create = useMutation(
    trpc.tasks.create.mutationOptions({
      onSuccess: async () => {
        setDialog(null);
        await refresh();
      },
    }),
  );

  const update = useMutation(
    trpc.tasks.update.mutationOptions({
      onSuccess: async () => {
        setDialog(null);
        await refresh();
      },
    }),
  );

  const archive = useMutation(
    trpc.tasks.archive.mutationOptions({
      onSuccess: async (archived) => {
        setUndo({ kind: "archived", task: archived });
        await refresh();
      },
    }),
  );

  const restore = useMutation(
    trpc.tasks.restore.mutationOptions({
      onSuccess: async () => {
        setUndo(null);
        await refresh();
      },
    }),
  );

  const remove = useMutation(
    trpc.tasks.delete.mutationOptions({
      onSuccess: async () => {
        const task = pendingDelete.current;
        pendingDelete.current = null;
        if (task !== null) setUndo({ kind: "deleted", task });
        await refresh();
      },
    }),
  );

  const recreate = useMutation(
    trpc.tasks.create.mutationOptions({
      onSuccess: async () => {
        setUndo(null);
        await refresh();
      },
    }),
  );

  const setRate = useMutation(
    trpc.rates.set.mutationOptions({
      onSuccess: async () => {
        setRateTaskId(null);
        await refresh();
      },
    }),
  );

  const deleteRate = useMutation(
    trpc.rates.delete.mutationOptions({
      onSuccess: async () => {
        await refresh();
      },
    }),
  );

  const unit = rateUnitForProject(project);
  const nextPosition =
    tasks.reduce((highest, task) => (task.position > highest ? task.position : highest), -1) + 1;

  function submitTask(payload: TaskPayload): void {
    if (dialog === null) return;
    if (dialog.mode === "create") create.mutate(payload);
    else update.mutate({ id: dialog.task.id, ...payload });
  }

  function undoAction(): void {
    if (undo === null) return;
    if (undo.kind === "archived") restore.mutate({ id: undo.task.id });
    else recreate.mutate(taskDtoToPayload(undo.task));
  }

  const undoPending = restore.isPending || recreate.isPending;

  return (
    <section
      aria-labelledby="project-tasks-heading"
      className="space-y-4 rounded-lg border border-border bg-card p-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h2 id="project-tasks-heading" className="text-lg font-semibold">
            {t("tasks.title")}
          </h2>
          <p className="text-sm text-muted-foreground">{t("tasks.description")}</p>
        </div>
        <Button
          type="button"
          size="sm"
          disabled={project.archivedAt !== null}
          onClick={() => {
            setDialog({ mode: "create" });
          }}
        >
          {t("tasks.create")}
        </Button>
      </div>

      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={includeArchived}
          onChange={(event) => {
            onIncludeArchivedChange(event.target.checked);
          }}
        />
        <span>{t("tasks.showArchived")}</span>
      </label>

      {loading ? (
        <CardListSkeleton label={t("tasks.loading")} rows={2} />
      ) : tasks.length === 0 ? (
        <EmptyState title={t("tasks.empty")} description={t("tasks.emptyDescription")} />
      ) : (
        <ul className="space-y-3">
          {tasks.map((task) => {
            const override = rates.find(
              (rate) => rate.scope === "task" && rate.taskId === task.id && rate.unit === unit,
            );
            const editingRate = rateTaskId === task.id;
            return (
              <li key={task.id} className="space-y-3 rounded-md border border-border p-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-medium">{task.name}</p>
                      {task.archivedAt === null ? null : (
                        <Badge variant="outline">{t("badges.archived")}</Badge>
                      )}
                      {task.isBillable ? null : (
                        <Badge variant="outline">{t("badges.nonBillable")}</Badge>
                      )}
                      {task.estimateSeconds === null ? null : (
                        <span className="text-xs text-muted-foreground">
                          {t("tasks.estimated", {
                            hours: formatSecondsAsHours(BigInt(task.estimateSeconds)),
                          })}
                        </span>
                      )}
                    </div>
                    {task.description === null ? null : (
                      <p className="text-sm text-muted-foreground">{task.description}</p>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setDialog({ mode: "edit", task });
                      }}
                    >
                      {t("actions.edit")}
                    </Button>
                    {task.archivedAt === null ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={archive.isPending}
                        onClick={() => {
                          archive.mutate({ id: task.id });
                        }}
                      >
                        {t("actions.archive")}
                      </Button>
                    ) : (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={restore.isPending}
                        onClick={() => {
                          restore.mutate({ id: task.id });
                        }}
                      >
                        {t("actions.restore")}
                      </Button>
                    )}
                    <Button
                      type="button"
                      size="sm"
                      variant="destructive"
                      disabled={remove.isPending}
                      onClick={() => {
                        pendingDelete.current = task;
                        remove.mutate({ id: task.id });
                      }}
                    >
                      {t("actions.delete")}
                    </Button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <RateStatus
                    clientId={project.clientId}
                    projectId={project.id}
                    taskId={task.id}
                    unit={unit}
                    context="task"
                  />
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => {
                        setRateTaskId(editingRate ? null : task.id);
                      }}
                    >
                      {override === undefined ? t("rate.override") : t("rate.editOverride")}
                    </Button>
                    {override === undefined ? null : (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        disabled={deleteRate.isPending}
                        onClick={() => {
                          deleteRate.mutate({ id: override.id });
                        }}
                      >
                        {t("rate.removeOverride")}
                      </Button>
                    )}
                  </div>
                </div>

                {editingRate ? (
                  <RateForm
                    key={`${task.id}-${override?.id ?? "new"}`}
                    target={{ scope: "task", taskId: task.id }}
                    {...(override === undefined ? {} : { existing: override })}
                    defaultCurrency={project.currency}
                    defaultUnit={unit}
                    submitting={setRate.isPending}
                    onSubmit={(payload) => {
                      setRate.mutate(payload);
                    }}
                    onCancel={() => {
                      setRateTaskId(null);
                    }}
                  />
                ) : null}
              </li>
            );
          })}
        </ul>
      )}

      <Dialog
        open={dialog !== null}
        onOpenChange={(open) => {
          if (!open) setDialog(null);
        }}
      >
        {dialog === null ? null : (
          <DialogContent closeLabel={t("close")}>
            <DialogHeader>
              <DialogTitle>
                {dialog.mode === "create" ? t("tasks.createTitle") : t("tasks.editTitle")}
              </DialogTitle>
              <DialogDescription>
                {dialog.mode === "create"
                  ? t("tasks.createDescription")
                  : t("tasks.editDescription")}
              </DialogDescription>
            </DialogHeader>
            <TaskForm
              key={dialog.mode === "create" ? "new" : dialog.task.id}
              projectId={project.id}
              {...(dialog.mode === "edit" ? { initial: dialog.task } : {})}
              nextPosition={nextPosition}
              submitting={create.isPending || update.isPending}
              onSubmit={submitTask}
              onCancel={() => {
                setDialog(null);
              }}
            />
          </DialogContent>
        )}
      </Dialog>

      {undo === null ? null : (
        <UndoNotice
          message={t(undo.kind === "archived" ? "undo.taskArchived" : "undo.taskDeleted", {
            name: undo.task.name,
          })}
          actionLabel={t("undo.action")}
          dismissLabel={t("undo.dismiss")}
          pending={undoPending}
          onAction={undoAction}
          onDismiss={() => {
            setUndo(null);
          }}
        />
      )}

      <TrpcErrorToasts
        errors={[
          create.error,
          update.error,
          archive.error,
          restore.error,
          remove.error,
          recreate.error,
          setRate.error,
          deleteRate.error,
        ]}
      />
    </section>
  );
}
