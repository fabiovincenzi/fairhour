"use client";

import { Badge, Button, DurationText, FormField, Input, formatClockDuration } from "@fairhour/ui";
import { entryDurationSeconds } from "@fairhour/core";
import { useTranslations } from "next-intl";
import { type SyntheticEvent, useState } from "react";

import { EntryForm } from "./entry-form";
import { groupEntriesByDay } from "./grouping";
import { largestOverlap, type OverlapSummary } from "./overlaps";
import { formatDayHeading, formatTime } from "./time";
import type {
  EntryBulkUpdatePayload,
  EntryDto,
  EntryUpdatePayload,
  ProjectOption,
  TagOption,
  TaskOption,
} from "./types";
import { splitMidpointValue, validateSplitInstant, type EntryFormPayload } from "./validation";

export interface EntriesListProps {
  readonly entries: readonly EntryDto[];
  readonly days: readonly string[];
  readonly timeZone: string;
  readonly locale: string;
  readonly now: string;
  readonly projects: readonly ProjectOption[];
  readonly tasks: readonly TaskOption[];
  readonly tags: readonly TagOption[];
  readonly overlaps: OverlapSummary;
  readonly selectedIds: ReadonlySet<string>;
  readonly onSelectionChange: (ids: ReadonlySet<string>) => void;
  readonly onUpdate: (input: EntryUpdatePayload) => Promise<boolean>;
  readonly onSplit: (id: string, at: string) => Promise<boolean>;
  readonly onDelete: (id: string) => Promise<boolean>;
  readonly onBulkUpdate: (
    ids: readonly string[],
    patch: Omit<EntryBulkUpdatePayload, "ids">,
  ) => Promise<boolean>;
  readonly onMerge: (ids: readonly string[]) => Promise<boolean>;
  readonly onDeleteSelected: (ids: readonly string[]) => Promise<boolean>;
  readonly pending?: boolean;
}

interface EntryRowProps {
  readonly entry: EntryDto;
  readonly timeZone: string;
  readonly locale: string;
  readonly now: string;
  readonly projects: readonly ProjectOption[];
  readonly tasks: readonly TaskOption[];
  readonly tags: readonly TagOption[];
  readonly overlaps: OverlapSummary;
  readonly selected: boolean;
  readonly onSelectedChange: (selected: boolean) => void;
  readonly onUpdate: (input: EntryUpdatePayload) => Promise<boolean>;
  readonly onSplit: (id: string, at: string) => Promise<boolean>;
  readonly onDelete: (id: string) => Promise<boolean>;
  readonly pending: boolean;
}

function EntryRow({
  entry,
  timeZone,
  locale,
  now,
  projects,
  tasks,
  tags,
  overlaps,
  selected,
  onSelectedChange,
  onUpdate,
  onSplit,
  onDelete,
  pending,
}: EntryRowProps) {
  const t = useTranslations("entries");
  const [mode, setMode] = useState<"view" | "edit" | "split">("view");
  const [splitValue, setSplitValue] = useState(() => splitMidpointValue(entry, timeZone));
  const [splitError, setSplitError] = useState<string | null>(null);

  const project = projects.find((item) => item.id === entry.projectId);
  const task = tasks.find((item) => item.id === entry.taskId);
  const entryTags = tags.filter((tag) => entry.tagIds.includes(tag.id));
  const seconds = entryDurationSeconds({ start: entry.startedAt, end: entry.endedAt }, now);
  const startLabel = formatTime(entry.startedAt, timeZone, locale);
  const endLabel =
    entry.endedAt === null ? t("badges.running") : formatTime(entry.endedAt, timeZone, locale);
  const description = entry.description === "" ? t("calendar.untitled") : entry.description;
  const overlapping = overlaps.ids.has(entry.id);
  const overlapSeconds = largestOverlap(overlaps.byEntry.get(entry.id));

  async function submitUpdate(payload: EntryFormPayload): Promise<void> {
    const ok = await onUpdate({
      id: entry.id,
      ...payload,
      tagIds: [...payload.tagIds],
    });
    if (ok) setMode("view");
  }

  async function submitSplit(event: SyntheticEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    const result = validateSplitInstant(entry, splitValue, timeZone);
    if (result.instant === null) {
      setSplitError(result.error ?? "validation.splitInside");
      return;
    }
    setSplitError(null);
    const ok = await onSplit(entry.id, result.instant);
    if (ok) setMode("view");
  }

  if (mode === "edit") {
    return (
      <li className="rounded-lg border border-border bg-card p-4">
        <EntryForm
          initial={entry}
          projects={projects}
          tasks={tasks}
          tags={tags}
          timeZone={timeZone}
          submitting={pending}
          onSubmit={(payload) => {
            void submitUpdate(payload);
          }}
          onCancel={() => {
            setMode("view");
          }}
        />
      </li>
    );
  }

  return (
    <li
      className={`rounded-lg border bg-card p-4 ${overlapping ? "border-danger" : "border-border"}`}
    >
      <div className="flex flex-wrap items-start gap-3">
        <input
          type="checkbox"
          className="mt-1 size-4"
          checked={selected}
          aria-label={t("selection.select", { description })}
          onChange={(event) => {
            onSelectedChange(event.target.checked);
          }}
        />
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-sm tabular-nums">
              {t("timeRange", { start: startLabel, end: endLabel })}
            </span>
            <DurationText
              seconds={seconds}
              className="text-sm font-semibold tabular-nums text-muted-foreground"
            />
            {entry.endedAt === null ? <Badge variant="success">{t("badges.running")}</Badge> : null}
            {entry.billable ? null : <Badge variant="outline">{t("badges.nonBillable")}</Badge>}
            {overlapping ? (
              <Badge
                variant="warning"
                title={
                  overlapSeconds === null
                    ? undefined
                    : t("overlaps.entry", {
                        duration: formatClockDuration(overlapSeconds),
                      })
                }
              >
                {t("badges.overlap")}
              </Badge>
            ) : null}
          </div>
          <p className="font-medium">{description}</p>
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            {entry.projectId === null ? (
              <span>{t("groups.noProject")}</span>
            ) : (
              <span>{project?.name ?? t("groups.unknownProject")}</span>
            )}
            {entry.taskId === null ? null : <span>{task?.name ?? t("groups.unknownTask")}</span>}
            {entryTags.map((tag) => (
              <Badge key={tag.id} variant="outline">
                {tag.name}
              </Badge>
            ))}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => {
              setMode("edit");
            }}
          >
            {t("actions.edit")}
          </Button>
          {entry.endedAt === null ? null : (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                setSplitValue(splitMidpointValue(entry, timeZone));
                setSplitError(null);
                setMode("split");
              }}
            >
              {t("actions.split")}
            </Button>
          )}
          <Button
            type="button"
            size="sm"
            variant="destructive"
            disabled={pending}
            onClick={() => {
              void onDelete(entry.id);
            }}
          >
            {t("actions.delete")}
          </Button>
        </div>
      </div>

      {mode === "split" ? (
        <form
          onSubmit={(event) => {
            void submitSplit(event);
          }}
          className="mt-4 flex flex-wrap items-end gap-3 border-t border-border pt-4"
        >
          <FormField
            label={t("fields.splitAt")}
            {...(splitError === null ? {} : { error: t(splitError) })}
          >
            <Input
              type="datetime-local"
              step={1}
              value={splitValue}
              onChange={(event) => {
                setSplitValue(event.target.value);
              }}
            />
          </FormField>
          <Button type="submit" size="sm" disabled={pending}>
            {t("actions.confirmSplit")}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => {
              setMode("view");
            }}
          >
            {t("actions.cancel")}
          </Button>
        </form>
      ) : null}
    </li>
  );
}

/** The entries list grouped by local day with inline edit, split, merge, bulk actions and overlaps. */
export function EntriesList({
  entries,
  days,
  timeZone,
  locale,
  now,
  projects,
  tasks,
  tags,
  overlaps,
  selectedIds,
  onSelectionChange,
  onUpdate,
  onSplit,
  onDelete,
  onBulkUpdate,
  onMerge,
  onDeleteSelected,
  pending = false,
}: EntriesListProps) {
  const t = useTranslations("entries");
  const [bulkProjectId, setBulkProjectId] = useState("");
  const [bulkTaskId, setBulkTaskId] = useState("");

  const groups = groupEntriesByDay(entries, timeZone, now, days);
  const visibleById = new Map(entries.map((entry) => [entry.id, entry]));
  const selectedEntries = [...selectedIds]
    .map((id) => visibleById.get(id))
    .filter((entry): entry is EntryDto => entry !== undefined);
  const bulkTasks = tasks.filter((task) => task.projectId === bulkProjectId);

  function toggleSelected(id: string, selected: boolean): void {
    const next = new Set(selectedIds);
    if (selected) next.add(id);
    else next.delete(id);
    onSelectionChange(next);
  }

  async function applyBulkProject(): Promise<void> {
    const ids = selectedEntries.map((entry) => entry.id);
    if (ids.length === 0) return;
    const ok = await onBulkUpdate(ids, {
      projectId: bulkProjectId === "" ? null : bulkProjectId,
      taskId: bulkProjectId === "" || bulkTaskId === "" ? null : bulkTaskId,
    });
    if (ok) {
      setBulkProjectId("");
      setBulkTaskId("");
      onSelectionChange(new Set());
    }
  }

  async function markBillable(billable: boolean): Promise<void> {
    const ids = selectedEntries.map((entry) => entry.id);
    if (ids.length === 0) return;
    const ok = await onBulkUpdate(ids, { billable });
    if (ok) onSelectionChange(new Set());
  }

  async function mergeSelected(): Promise<void> {
    const ids = [...selectedEntries]
      .sort((left, right) =>
        left.startedAt < right.startedAt ? -1 : left.startedAt > right.startedAt ? 1 : 0,
      )
      .map((entry) => entry.id);
    if (ids.length < 2) return;
    const ok = await onMerge(ids);
    if (ok) onSelectionChange(new Set());
  }

  async function deleteSelected(): Promise<void> {
    const ids = selectedEntries.map((entry) => entry.id);
    if (ids.length === 0) return;
    const ok = await onDeleteSelected(ids);
    if (ok) onSelectionChange(new Set());
  }

  if (groups.length === 0) {
    return (
      <div className="rounded-lg border border-dashed border-border p-6 text-center">
        <p className="font-medium">{t("empty")}</p>
        <p className="text-sm text-muted-foreground">{t("emptyDescription")}</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {selectedEntries.length > 0 ? (
        <div
          role="region"
          aria-label={t("bulk.label")}
          className="space-y-3 rounded-lg border border-border bg-muted/40 p-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm font-medium">
              {t("selection.selected", { count: selectedEntries.length })}
            </p>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                onSelectionChange(new Set());
              }}
            >
              {t("actions.clearSelection")}
            </Button>
          </div>
          <div className="flex flex-wrap items-end gap-2">
            <label className="flex flex-col gap-1 text-xs text-muted-foreground">
              <span>{t("fields.project")}</span>
              <select
                value={bulkProjectId}
                className="h-9 rounded-md border border-input bg-background px-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                onChange={(event) => {
                  const projectId = event.target.value;
                  setBulkProjectId(projectId);
                  setBulkTaskId("");
                }}
              >
                <option value="">{t("fields.noProject")}</option>
                {projects.map((project) => (
                  <option key={project.id} value={project.id}>
                    {project.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-xs text-muted-foreground">
              <span>{t("fields.task")}</span>
              <select
                value={bulkTaskId}
                disabled={bulkProjectId === ""}
                className="h-9 rounded-md border border-input bg-background px-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
                onChange={(event) => {
                  setBulkTaskId(event.target.value);
                }}
              >
                <option value="">{t("fields.noTask")}</option>
                {bulkTasks.map((task) => (
                  <option key={task.id} value={task.id}>
                    {task.name}
                  </option>
                ))}
              </select>
            </label>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={pending}
              onClick={() => {
                void applyBulkProject();
              }}
            >
              {t("actions.applyProject")}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={pending}
              onClick={() => {
                void markBillable(true);
              }}
            >
              {t("actions.markBillable")}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={pending}
              onClick={() => {
                void markBillable(false);
              }}
            >
              {t("actions.markNonBillable")}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={pending || selectedEntries.length < 2}
              onClick={() => {
                void mergeSelected();
              }}
            >
              {t("actions.merge")}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="destructive"
              disabled={pending}
              onClick={() => {
                void deleteSelected();
              }}
            >
              {t("actions.deleteSelected")}
            </Button>
          </div>
        </div>
      ) : null}

      {groups.map((group) => (
        <section key={group.date} aria-labelledby={`day-${group.date}`}>
          <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
            <h2 id={`day-${group.date}`} className="text-lg font-semibold">
              {formatDayHeading(group.date, locale)}
            </h2>
            <span className="text-sm text-muted-foreground">
              {t("list.dayTotal", {
                duration: formatClockDuration(group.seconds),
              })}
            </span>
          </div>
          <ul className="space-y-2">
            {group.entries.map((entry) => (
              <EntryRow
                key={entry.id}
                entry={entry}
                timeZone={timeZone}
                locale={locale}
                now={now}
                projects={projects}
                tasks={tasks}
                tags={tags}
                overlaps={overlaps}
                selected={selectedIds.has(entry.id)}
                onSelectedChange={(selected) => {
                  toggleSelected(entry.id, selected);
                }}
                onUpdate={onUpdate}
                onSplit={onSplit}
                onDelete={onDelete}
                pending={pending}
              />
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
