"use client";

import type { QuickAddIssueCode } from "@fairhour/core";
import {
  Badge,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DurationText,
  FormField,
  Input,
} from "@fairhour/ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocale, useTimeZone, useTranslations } from "next-intl";
import { type SyntheticEvent, useEffect, useMemo, useState } from "react";

import {
  buildQuickAddEntry,
  formatQuickAddDate,
  hasQuickAddErrors,
  parseQuickAddInput,
  planQuickAddTags,
  quickAddProjects,
} from "./quick-add";
import { useTRPC } from "../../lib/trpc/client";
import { TrpcErrorToasts } from "../../lib/trpc/error-toast";

const ISSUE_KEYS = {
  "missing-duration": "missingDuration",
  "zero-duration": "zeroDuration",
  "duration-over-24h": "durationOver24h",
  "conflicting-duration": "conflictingDuration",
  "multiple-durations": "multipleDurations",
  "invalid-duration": "invalidDuration",
  "ambiguous-duration": "ambiguousDuration",
  "invalid-time": "invalidTime",
  "empty-range": "emptyRange",
  "range-crosses-midnight": "rangeCrossesMidnight",
  "assumed-time-range": "assumedTimeRange",
  "assumed-pm": "assumedPm",
  "invalid-date": "invalidDate",
  "multiple-dates": "multipleDates",
  "future-date": "futureDate",
  "ambiguous-weekday": "ambiguousWeekday",
  "project-not-found": "projectNotFound",
  "ambiguous-project": "ambiguousProject",
  "input-too-long": "inputTooLong",
} as const satisfies Record<QuickAddIssueCode, string>;

export interface QuickAddDialogProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
}

/** Quick add box: parses plain-language input with a live preview and saves the entry. */
export function QuickAddDialog({ open, onOpenChange }: QuickAddDialogProps) {
  const t = useTranslations("quickAdd");
  const locale = useLocale();
  const timeZone = useTimeZone() ?? "UTC";
  const trpc = useTRPC();
  const queryClient = useQueryClient();

  const [input, setInput] = useState("");
  const [now, setNow] = useState(() => new Date().toISOString());
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setInput("");
    setNow(new Date().toISOString());
  }, [open]);

  const projectsQuery = useQuery({
    ...trpc.projects.list.queryOptions({ limit: 200 }),
    enabled: open,
  });
  const clientsQuery = useQuery({
    ...trpc.clients.list.queryOptions({ limit: 200 }),
    enabled: open,
  });
  const tagsQuery = useQuery({
    ...trpc.tags.list.queryOptions({ limit: 200 }),
    enabled: open,
  });

  const createEntryMutation = useMutation(trpc.entries.create.mutationOptions());

  const projects = projectsQuery.data?.items ?? [];
  const clients = clientsQuery.data?.items ?? [];
  const tags = tagsQuery.data?.items ?? [];

  const parserProjects = useMemo(() => quickAddProjects(projects, clients), [projects, clients]);
  const parserTags = useMemo(() => tags.map((tag) => tag.name), [tags]);

  const draft = useMemo(() => {
    if (input.trim() === "") return null;
    try {
      return parseQuickAddInput(input, {
        now,
        timeZone,
        locale,
        projects: parserProjects,
        tags: parserTags,
      });
    } catch {
      return null;
    }
  }, [input, now, timeZone, locale, parserProjects, parserTags]);

  const plan = useMemo(
    () => (draft === null ? null : buildQuickAddEntry(draft, timeZone)),
    [draft, timeZone],
  );
  const tagPlan = useMemo(
    () => (draft === null ? null : planQuickAddTags(draft.tags, tags)),
    [draft, tags],
  );
  const errors = draft !== null && hasQuickAddErrors(draft);
  const optionsLoading = projectsQuery.isLoading || clientsQuery.isLoading || tagsQuery.isLoading;
  const matchedProject =
    draft?.projectId === undefined
      ? undefined
      : parserProjects.find((project) => project.id === draft.projectId);
  const workspaceProject =
    draft?.projectId === undefined
      ? undefined
      : projects.find((project) => project.id === draft.projectId);
  const projectLabel =
    matchedProject === undefined
      ? t("noProject")
      : matchedProject.clientName === ""
        ? matchedProject.name
        : `${matchedProject.name} (${matchedProject.clientName})`;
  const confidence = draft?.confidence;
  const confidenceLabel =
    confidence === "high"
      ? t("confidence.high")
      : confidence === "medium"
        ? t("confidence.medium")
        : confidence === "low"
          ? t("confidence.low")
          : "";
  const confidenceVariant =
    confidence === "high" ? "success" : confidence === "medium" ? "warning" : "danger";

  async function submit(event: SyntheticEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (saving || draft === null || plan === null || tagPlan === null || errors || optionsLoading) {
      return;
    }
    setSaving(true);
    try {
      await createEntryMutation.mutateAsync({
        projectId: draft.projectId ?? null,
        taskId: null,
        description: draft.description,
        startedAt: plan.startedAt,
        endedAt: plan.endedAt,
        billable: workspaceProject?.isBillable ?? true,
        source: "web",
        tagIds: [...tagPlan.existingIds],
      });
      await queryClient.invalidateQueries({ queryKey: trpc.entries.pathKey() });
      setInput("");
      onOpenChange(false);
    } catch {
      // The mutation errors are shown by TrpcErrorToasts below; keep the dialog open.
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent closeLabel={t("close")} className="max-w-xl">
        <DialogHeader>
          <DialogTitle>{t("title")}</DialogTitle>
          <DialogDescription>{t("description")}</DialogDescription>
        </DialogHeader>

        <form onSubmit={(event) => void submit(event)} className="space-y-4">
          <FormField label={t("inputLabel")}>
            <Input
              name="quickAddInput"
              value={input}
              maxLength={1000}
              autoComplete="off"
              spellCheck={false}
              placeholder={t("placeholder")}
              onChange={(event) => {
                setInput(event.target.value);
              }}
            />
          </FormField>

          {draft === null ? (
            <p className="text-sm text-muted-foreground">{t("empty")}</p>
          ) : (
            <section
              aria-label={t("preview")}
              className="space-y-3 rounded-lg border border-border p-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-semibold">{t("preview")}</h3>
                <span className="flex items-center gap-2 text-xs">
                  <span className="text-muted-foreground">{t("confidence.label")}</span>
                  <Badge variant={confidenceVariant}>{confidenceLabel}</Badge>
                </span>
              </div>

              <dl className="grid grid-cols-[minmax(6rem,auto)_1fr] gap-x-4 gap-y-1 text-sm">
                <dt className="text-muted-foreground">{t("projectLabel")}</dt>
                <dd data-testid="quick-add-project">{projectLabel}</dd>
                <dt className="text-muted-foreground">{t("durationLabel")}</dt>
                <dd data-testid="quick-add-duration">
                  {draft.durationSeconds === undefined ? (
                    t("noDuration")
                  ) : (
                    <DurationText seconds={draft.durationSeconds} showSeconds />
                  )}
                </dd>
                <dt className="text-muted-foreground">{t("dateLabel")}</dt>
                <dd data-testid="quick-add-date">{formatQuickAddDate(draft.date, locale)}</dd>
                <dt className="text-muted-foreground">{t("descriptionLabel")}</dt>
                <dd>{draft.description === "" ? t("noDescription") : draft.description}</dd>
                <dt className="text-muted-foreground">{t("tagsLabel")}</dt>
                <dd>
                  {draft.tags.length === 0
                    ? t("noTags")
                    : draft.tags.map((tag) => `#${tag}`).join(" ")}
                  {tagPlan !== null && tagPlan.missingNames.length > 0 ? (
                    <span className="mt-1 block text-xs text-warning-subtle-foreground">
                      {t("missingTags", {
                        tags: tagPlan.missingNames.map((name) => `#${name}`).join(" "),
                      })}
                    </span>
                  ) : null}
                </dd>
              </dl>

              {draft.issues.length === 0 ? null : (
                <div
                  role={errors ? "alert" : "status"}
                  className={`space-y-1 rounded-md border p-2 text-sm ${
                    errors
                      ? "border-danger bg-danger-subtle text-danger-subtle-foreground"
                      : "border-warning bg-warning-subtle text-warning-subtle-foreground"
                  }`}
                >
                  {draft.issues.map((issue, index) => (
                    <p key={`${issue.code}-${index.toString()}`}>
                      {t(`issues.${ISSUE_KEYS[issue.code]}`)}
                    </p>
                  ))}
                </div>
              )}
            </section>
          )}

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="submit"
              disabled={saving || optionsLoading || draft === null || plan === null || errors}
            >
              {saving || createEntryMutation.isPending ? t("saving") : t("save")}
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                onOpenChange(false);
              }}
            >
              {t("cancel")}
            </Button>
          </div>
        </form>

        <TrpcErrorToasts
          errors={[
            projectsQuery.error,
            clientsQuery.error,
            tagsQuery.error,
            createEntryMutation.error,
          ]}
        />
      </DialogContent>
    </Dialog>
  );
}
