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
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { useRef, useState } from "react";

import { formatMoneyAmount, groupProjectsByClient, rateUnitForProject } from "./format";
import { ProjectForm } from "./project-form";
import { RateStatus } from "./rate-status";
import type { ProjectDto, ProjectPayload } from "./types";
import { projectDtoToPayload } from "./validation";
import { UndoNotice } from "./undo-notice";
import { CardListSkeleton } from "@/components/loading-skeletons";
import { useTRPC } from "@/lib/trpc/client";
import { TrpcErrorToasts } from "@/lib/trpc/error-toast";

type DialogState =
  { readonly mode: "create" } | { readonly mode: "edit"; readonly project: ProjectDto };

type UndoState =
  | { readonly kind: "archived"; readonly project: ProjectDto }
  | { readonly kind: "deleted"; readonly project: ProjectDto };

/** The projects page: grouped by client with project CRUD and rate inheritance. */
export function ProjectListScreen() {
  const t = useTranslations("projects");
  const locale = useLocale();
  const trpc = useTRPC();
  const queryClient = useQueryClient();

  const [includeArchived, setIncludeArchived] = useState(false);
  const [dialog, setDialog] = useState<DialogState | null>(null);
  const [undo, setUndo] = useState<UndoState | null>(null);
  const pendingDelete = useRef<ProjectDto | null>(null);

  const clientsQuery = useQuery(
    trpc.clients.list.queryOptions({ limit: 200, includeArchived: true }),
  );
  const projectsQuery = useQuery(trpc.projects.list.queryOptions({ limit: 200, includeArchived }));

  async function invalidateProjects(): Promise<void> {
    await queryClient.invalidateQueries({ queryKey: trpc.projects.pathKey() });
  }

  const create = useMutation(
    trpc.projects.create.mutationOptions({
      onSuccess: async () => {
        setDialog(null);
        await invalidateProjects();
      },
    }),
  );

  const update = useMutation(
    trpc.projects.update.mutationOptions({
      onSuccess: async () => {
        setDialog(null);
        await invalidateProjects();
      },
    }),
  );

  const archive = useMutation(
    trpc.projects.archive.mutationOptions({
      onSuccess: async (archived) => {
        setUndo({ kind: "archived", project: archived });
        await invalidateProjects();
      },
    }),
  );

  const restore = useMutation(
    trpc.projects.restore.mutationOptions({
      onSuccess: async () => {
        setUndo(null);
        await invalidateProjects();
      },
    }),
  );

  const remove = useMutation(
    trpc.projects.delete.mutationOptions({
      onSuccess: async () => {
        const project = pendingDelete.current;
        pendingDelete.current = null;
        if (project !== null) setUndo({ kind: "deleted", project });
        await invalidateProjects();
      },
    }),
  );

  const recreate = useMutation(
    trpc.projects.create.mutationOptions({
      onSuccess: async () => {
        setUndo(null);
        await invalidateProjects();
      },
    }),
  );

  const clients = clientsQuery.data?.items ?? [];
  const activeClients = clients.filter((client) => client.archivedAt === null);
  const projects = projectsQuery.data?.items ?? [];
  const groups = groupProjectsByClient(projects, clients);

  function submitProject(payload: ProjectPayload): void {
    if (dialog === null) return;
    if (dialog.mode === "create") create.mutate(payload);
    else update.mutate({ id: dialog.project.id, ...payload, color: dialog.project.color });
  }

  function undoAction(): void {
    if (undo === null) return;
    if (undo.kind === "archived") restore.mutate({ id: undo.project.id });
    else recreate.mutate(projectDtoToPayload(undo.project));
  }

  const undoPending = restore.isPending || recreate.isPending;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight">{t("title")}</h1>
          <p className="text-sm text-muted-foreground">{t("description")}</p>
        </div>
        <Button
          type="button"
          disabled={activeClients.length === 0}
          onClick={() => {
            setDialog({ mode: "create" });
          }}
        >
          {t("create")}
        </Button>
      </div>

      {activeClients.length === 0 && !clientsQuery.isLoading ? (
        <p className="text-sm text-muted-foreground">{t("noClients")}</p>
      ) : null}

      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={includeArchived}
          onChange={(event) => {
            setIncludeArchived(event.target.checked);
          }}
        />
        <span>{t("filters.showArchived")}</span>
      </label>

      {projectsQuery.isLoading ? (
        <CardListSkeleton label={t("loading")} rows={3} />
      ) : groups.length === 0 ? (
        <EmptyState title={t("empty")} description={t("emptyDescription")} />
      ) : (
        <div className="space-y-6">
          {groups.map((group) => (
            <section key={group.clientId} aria-labelledby={`client-${group.clientId}`}>
              <div className="mb-2 flex flex-wrap items-center gap-2">
                <h2 id={`client-${group.clientId}`} className="text-lg font-semibold">
                  {group.client?.name ?? t("groups.unknownClient")}
                </h2>
                {group.client?.archivedAt === null || group.client === undefined ? null : (
                  <Badge variant="secondary">{t("badges.archived")}</Badge>
                )}
              </div>
              <ul className="space-y-3">
                {group.projects.map((project) => (
                  <li
                    key={project.id}
                    className="space-y-3 rounded-lg border border-border bg-card p-4"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <Link
                            href={`/projects/${project.id}`}
                            className="font-medium text-primary underline-offset-4 hover:underline"
                          >
                            {project.name}
                          </Link>
                          <Badge variant="secondary">
                            {t(`billingMode.${project.billingMode}`)}
                          </Badge>
                          {project.billingMode === "fixed" && project.fixedAmount !== null ? (
                            <Badge variant="outline">
                              {formatMoneyAmount(
                                project.fixedAmount.amount,
                                project.fixedAmount.currency,
                                locale,
                              )}
                            </Badge>
                          ) : null}
                          {project.archivedAt === null ? null : (
                            <Badge variant="outline">{t("badges.archived")}</Badge>
                          )}
                          {project.isBillable ? null : (
                            <Badge variant="outline">{t("badges.nonBillable")}</Badge>
                          )}
                        </div>
                        {project.code === null ? null : (
                          <p className="text-xs text-muted-foreground">{project.code}</p>
                        )}
                        {project.description === null ? null : (
                          <p className="text-sm text-muted-foreground">{project.description}</p>
                        )}
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setDialog({ mode: "edit", project });
                          }}
                        >
                          {t("actions.edit")}
                        </Button>
                        {project.archivedAt === null ? (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={archive.isPending}
                            onClick={() => {
                              archive.mutate({ id: project.id });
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
                              restore.mutate({ id: project.id });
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
                            pendingDelete.current = project;
                            remove.mutate({ id: project.id });
                          }}
                        >
                          {t("actions.delete")}
                        </Button>
                      </div>
                    </div>
                    <RateStatus
                      clientId={project.clientId}
                      projectId={project.id}
                      unit={rateUnitForProject(project)}
                      context="project"
                    />
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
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
                {dialog.mode === "create" ? t("createTitle") : t("editTitle")}
              </DialogTitle>
              <DialogDescription>
                {dialog.mode === "create" ? t("createDescription") : t("editDescription")}
              </DialogDescription>
            </DialogHeader>
            <ProjectForm
              key={dialog.mode === "create" ? "new" : dialog.project.id}
              clients={dialog.mode === "create" ? activeClients : clients}
              {...(dialog.mode === "edit" ? { initial: dialog.project } : {})}
              submitting={create.isPending || update.isPending}
              onSubmit={submitProject}
              onCancel={() => {
                setDialog(null);
              }}
            />
          </DialogContent>
        )}
      </Dialog>

      {undo === null ? null : (
        <UndoNotice
          message={t(undo.kind === "archived" ? "undo.projectArchived" : "undo.projectDeleted", {
            name: undo.project.name,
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
          clientsQuery.error,
          projectsQuery.error,
          create.error,
          update.error,
          archive.error,
          restore.error,
          remove.error,
          recreate.error,
        ]}
      />
    </div>
  );
}
