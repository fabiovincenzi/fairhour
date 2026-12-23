"use client";

import {
  Badge,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@fairhour/ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";

import { BudgetBurn } from "../budgets/budget-burn";
import { BudgetForm } from "./budget-form";
import {
  formatLocalDate,
  formatMoneyAmount,
  formatSecondsAsHours,
  formatThresholdPercent,
  rateUnitForProject,
} from "./format";
import { ProjectForm } from "./project-form";
import { RateForm } from "./rate-form";
import { RateStatus } from "./rate-status";
import { TaskSection } from "./task-section";
import type { ProjectDto, ProjectPayload } from "./types";
import { UndoNotice } from "./undo-notice";
import { FormSkeleton, PageSkeleton } from "@/components/loading-skeletons";
import { useTRPC } from "@/lib/trpc/client";
import { TrpcErrorToasts } from "@/lib/trpc/error-toast";

export interface ProjectDetailScreenProps {
  readonly projectId: string;
}

/** One project with its rates, tasks and budget. */
export function ProjectDetailScreen({ projectId }: ProjectDetailScreenProps) {
  const t = useTranslations("projects");
  const locale = useLocale();
  const trpc = useTRPC();
  const queryClient = useQueryClient();

  const [includeArchivedTasks, setIncludeArchivedTasks] = useState(false);
  const [editingProject, setEditingProject] = useState(false);
  const [editingRate, setEditingRate] = useState(false);
  const [undo, setUndo] = useState<ProjectDto | null>(null);

  const projectQuery = useQuery(trpc.projects.get.queryOptions({ id: projectId }));
  const clientsQuery = useQuery(
    trpc.clients.list.queryOptions({ limit: 200, includeArchived: true }),
  );
  const tasksQuery = useQuery(
    trpc.tasks.list.queryOptions({
      projectId,
      limit: 200,
      includeArchived: includeArchivedTasks,
    }),
  );
  const ratesQuery = useQuery(trpc.rates.list.queryOptions({ limit: 200 }));
  const budgetsQuery = useQuery(trpc.budgets.list.queryOptions({ projectId, limit: 200 }));

  const project = projectQuery.data;

  async function invalidateAll(): Promise<void> {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: trpc.projects.pathKey() }),
      queryClient.invalidateQueries({ queryKey: trpc.tasks.pathKey() }),
      queryClient.invalidateQueries({ queryKey: trpc.rates.pathKey() }),
      queryClient.invalidateQueries({ queryKey: trpc.budgets.pathKey() }),
    ]);
  }

  async function invalidateRates(): Promise<void> {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: trpc.rates.pathKey() }),
      queryClient.invalidateQueries({ queryKey: trpc.projects.pathKey() }),
    ]);
  }

  const updateProject = useMutation(
    trpc.projects.update.mutationOptions({
      onSuccess: async () => {
        setEditingProject(false);
        await invalidateAll();
      },
    }),
  );

  const archiveProject = useMutation(
    trpc.projects.archive.mutationOptions({
      onSuccess: async (archived) => {
        setUndo(archived);
        await invalidateAll();
      },
    }),
  );

  const restoreProject = useMutation(
    trpc.projects.restore.mutationOptions({
      onSuccess: async () => {
        setUndo(null);
        await invalidateAll();
      },
    }),
  );

  const setRate = useMutation(
    trpc.rates.set.mutationOptions({
      onSuccess: async () => {
        setEditingRate(false);
        await invalidateRates();
      },
    }),
  );

  const deleteRate = useMutation(
    trpc.rates.delete.mutationOptions({
      onSuccess: async () => {
        setEditingRate(false);
        await invalidateRates();
      },
    }),
  );

  const upsertBudget = useMutation(
    trpc.budgets.upsert.mutationOptions({
      onSuccess: async () => {
        await queryClient.invalidateQueries({ queryKey: trpc.budgets.pathKey() });
      },
    }),
  );

  const deleteBudget = useMutation(
    trpc.budgets.delete.mutationOptions({
      onSuccess: async () => {
        await queryClient.invalidateQueries({ queryKey: trpc.budgets.pathKey() });
      },
    }),
  );

  function submitProject(payload: ProjectPayload): void {
    if (project === undefined) return;
    updateProject.mutate({ id: project.id, ...payload, color: project.color });
  }

  if (projectQuery.isLoading) {
    return <PageSkeleton label={t("project.loading")} action={false} rows={3} />;
  }

  if (project === undefined) {
    return (
      <div className="space-y-4">
        <Link href="/projects" className="text-sm text-primary underline-offset-4 hover:underline">
          {t("project.back")}
        </Link>
        <h1 className="text-2xl font-semibold tracking-tight">{t("project.notFound")}</h1>
        <p className="text-sm text-muted-foreground">{t("project.notFoundDescription")}</p>
        <TrpcErrorToasts errors={[projectQuery.error]} />
      </div>
    );
  }

  const clients = clientsQuery.data?.items ?? [];
  const client = clients.find((item) => item.id === project.clientId);
  const tasks = tasksQuery.data?.items ?? [];
  const rates = ratesQuery.data ?? [];
  const budget = (budgetsQuery.data ?? []).find((item) => item.projectId === project.id);
  const unit = rateUnitForProject(project);
  const projectRate = rates.find(
    (rate) => rate.scope === "project" && rate.projectId === project.id && rate.unit === unit,
  );

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <Link href="/projects" className="text-sm text-primary underline-offset-4 hover:underline">
          {t("project.back")}
        </Link>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-semibold tracking-tight">{project.name}</h1>
              <Badge variant="secondary">{t(`billingMode.${project.billingMode}`)}</Badge>
              {project.archivedAt === null ? null : (
                <Badge variant="outline">{t("badges.archived")}</Badge>
              )}
              {project.isBillable ? null : (
                <Badge variant="outline">{t("badges.nonBillable")}</Badge>
              )}
            </div>
            <p className="text-sm text-muted-foreground">
              {client?.name ?? t("groups.unknownClient")}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                setEditingProject(true);
              }}
            >
              {t("actions.edit")}
            </Button>
            {project.archivedAt === null ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={archiveProject.isPending}
                onClick={() => {
                  archiveProject.mutate({ id: project.id });
                }}
              >
                {t("actions.archive")}
              </Button>
            ) : (
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={restoreProject.isPending}
                onClick={() => {
                  restoreProject.mutate({ id: project.id });
                }}
              >
                {t("actions.restore")}
              </Button>
            )}
          </div>
        </div>
        {project.archivedAt === null ? null : (
          <p className="text-sm text-muted-foreground">{t("project.archived")}</p>
        )}
      </div>

      <section
        aria-labelledby="project-overview-heading"
        className="space-y-4 rounded-lg border border-border bg-card p-4"
      >
        <h2 id="project-overview-heading" className="text-lg font-semibold">
          {t("project.overview")}
        </h2>
        {project.code === null ? null : (
          <p className="text-sm text-muted-foreground">{project.code}</p>
        )}
        {project.description === null ? null : <p className="text-sm">{project.description}</p>}
        <dl className="grid gap-3 text-sm sm:grid-cols-2">
          <div>
            <dt className="font-medium">{t("fields.client")}</dt>
            <dd className="text-muted-foreground">{client?.name ?? t("groups.unknownClient")}</dd>
          </div>
          <div>
            <dt className="font-medium">{t("fields.currency")}</dt>
            <dd className="text-muted-foreground">{project.currency}</dd>
          </div>
          <div>
            <dt className="font-medium">{t("fields.billingMode")}</dt>
            <dd className="text-muted-foreground">{t(`billingMode.${project.billingMode}`)}</dd>
          </div>
          {project.billingMode === "fixed" && project.fixedAmount !== null ? (
            <div>
              <dt className="font-medium">{t("fields.fixedAmount")}</dt>
              <dd className="text-muted-foreground">
                {formatMoneyAmount(
                  project.fixedAmount.amount,
                  project.fixedAmount.currency,
                  locale,
                )}
              </dd>
            </div>
          ) : null}
          {project.billingMode === "day-rate" &&
          project.hoursPerDay !== null &&
          project.halfDayMaxHours !== null ? (
            <div>
              <dt className="font-medium">{t("billingMode.day-rate")}</dt>
              <dd className="text-muted-foreground">
                {t("project.dayRate", {
                  hours: project.hoursPerDay,
                  halfDay: project.halfDayMaxHours,
                })}
              </dd>
            </div>
          ) : null}
          {project.startsOn === null ? null : (
            <div>
              <dt className="font-medium">{t("fields.startsOn")}</dt>
              <dd className="text-muted-foreground">{formatLocalDate(project.startsOn, locale)}</dd>
            </div>
          )}
          {project.endsOn === null ? null : (
            <div>
              <dt className="font-medium">{t("fields.endsOn")}</dt>
              <dd className="text-muted-foreground">{formatLocalDate(project.endsOn, locale)}</dd>
            </div>
          )}
          <div>
            <dt className="font-medium">{t("fields.roundingKind")}</dt>
            <dd className="text-muted-foreground">
              {project.roundingKind === "none"
                ? t("roundingKind.none")
                : project.roundingMinutes === null || project.roundingDirection === null
                  ? t("roundingKind.step")
                  : t("project.roundingDetails", {
                      minutes: project.roundingMinutes,
                      direction: t(`roundingDirection.${project.roundingDirection}`),
                      scope: t(`roundingScope.${project.roundingScope}`),
                    })}
            </dd>
          </div>
        </dl>
      </section>

      <section
        aria-labelledby="project-rate-heading"
        className="space-y-4 rounded-lg border border-border bg-card p-4"
      >
        <div className="space-y-1">
          <h2 id="project-rate-heading" className="text-lg font-semibold">
            {t("rate.title")}
          </h2>
          <p className="text-sm text-muted-foreground">{t("rate.hint")}</p>
        </div>
        <RateStatus
          clientId={project.clientId}
          projectId={project.id}
          unit={unit}
          context="project"
        />
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => {
              setEditingRate((current) => !current);
            }}
          >
            {projectRate === undefined ? t("rate.override") : t("rate.editOverride")}
          </Button>
          {projectRate === undefined ? null : (
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={deleteRate.isPending}
              onClick={() => {
                deleteRate.mutate({ id: projectRate.id });
              }}
            >
              {t("rate.removeOverride")}
            </Button>
          )}
        </div>
        {editingRate ? (
          <RateForm
            key={`${project.id}-${projectRate?.id ?? "new"}`}
            target={{ scope: "project", projectId: project.id }}
            {...(projectRate === undefined ? {} : { existing: projectRate })}
            defaultCurrency={project.currency}
            defaultUnit={unit}
            submitting={setRate.isPending}
            onSubmit={(payload) => {
              setRate.mutate(payload);
            }}
            onCancel={() => {
              setEditingRate(false);
            }}
          />
        ) : null}
      </section>

      <TaskSection
        project={project}
        tasks={tasks}
        rates={rates}
        loading={tasksQuery.isLoading}
        includeArchived={includeArchivedTasks}
        onIncludeArchivedChange={setIncludeArchivedTasks}
        onInvalidate={invalidateAll}
      />

      <section
        aria-labelledby="project-budget-heading"
        className="space-y-4 rounded-lg border border-border bg-card p-4"
      >
        <div className="space-y-1">
          <h2 id="project-budget-heading" className="text-lg font-semibold">
            {t("budget.title")}
          </h2>
          <p className="text-sm text-muted-foreground">{t("budget.description")}</p>
        </div>
        {budget === undefined ? (
          <p className="text-sm text-muted-foreground">{t("budget.none")}</p>
        ) : (
          <div className="space-y-3">
            <div className="space-y-1 text-sm">
              <p>
                {budget.kind === "hours" && budget.seconds !== null
                  ? t("budget.configuredHours", {
                      hours: formatSecondsAsHours(BigInt(budget.seconds)),
                    })
                  : budget.amount === null
                    ? null
                    : t("budget.configuredAmount", {
                        amount: formatMoneyAmount(
                          budget.amount.amount,
                          budget.amount.currency,
                          locale,
                        ),
                      })}
              </p>
              <p className="text-muted-foreground">
                {t("budget.alerts", {
                  thresholds: budget.thresholds.map(formatThresholdPercent).join(", "),
                })}
              </p>
            </div>
            <BudgetBurn key={budget.id} project={project} budget={budget} />
          </div>
        )}
        {budgetsQuery.isLoading ? (
          <FormSkeleton label={t("budget.loading")} fields={2} />
        ) : (
          <BudgetForm
            key={budget?.id ?? "new"}
            projectId={project.id}
            {...(budget === undefined ? {} : { existing: budget })}
            defaultCurrency={project.currency}
            submitting={upsertBudget.isPending}
            removing={deleteBudget.isPending}
            onSubmit={(payload) => {
              upsertBudget.mutate(payload);
            }}
            {...(budget === undefined
              ? {}
              : {
                  onRemove: () => {
                    deleteBudget.mutate({ id: budget.id });
                  },
                })}
          />
        )}
      </section>

      <Dialog
        open={editingProject}
        onOpenChange={(open) => {
          setEditingProject(open);
        }}
      >
        {editingProject ? (
          <DialogContent closeLabel={t("close")}>
            <DialogHeader>
              <DialogTitle>{t("editTitle")}</DialogTitle>
              <DialogDescription>{t("editDescription")}</DialogDescription>
            </DialogHeader>
            <ProjectForm
              key={project.id}
              clients={clients}
              initial={project}
              submitting={updateProject.isPending}
              onSubmit={submitProject}
              onCancel={() => {
                setEditingProject(false);
              }}
            />
          </DialogContent>
        ) : null}
      </Dialog>

      {undo === null ? null : (
        <UndoNotice
          message={t("undo.projectArchived", { name: undo.name })}
          actionLabel={t("undo.action")}
          dismissLabel={t("undo.dismiss")}
          pending={restoreProject.isPending}
          onAction={() => {
            restoreProject.mutate({ id: undo.id });
          }}
          onDismiss={() => {
            setUndo(null);
          }}
        />
      )}

      <TrpcErrorToasts
        errors={[
          projectQuery.error,
          clientsQuery.error,
          tasksQuery.error,
          ratesQuery.error,
          budgetsQuery.error,
          updateProject.error,
          archiveProject.error,
          restoreProject.error,
          setRate.error,
          deleteRate.error,
          upsertBudget.error,
          deleteBudget.error,
        ]}
      />
    </div>
  );
}
