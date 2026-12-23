"use client";

import { Button, FormField, Input } from "@fairhour/ui";
import { useTranslations } from "next-intl";
import { type SyntheticEvent, useState } from "react";

import type { EntryDto, ProjectOption, TagOption, TaskOption } from "./types";
import {
  emptyEntryFormValues,
  entryFormValuesFromDto,
  validateEntryFormValues,
  type EntryFormPayload,
  type EntryFormValues,
} from "./validation";

export interface EntryFormProps {
  readonly initial?: EntryDto;
  readonly defaultStart?: string;
  readonly defaultEnd?: string;
  readonly projects: readonly ProjectOption[];
  readonly tasks: readonly TaskOption[];
  readonly tags: readonly TagOption[];
  readonly timeZone: string;
  readonly submitting?: boolean;
  readonly submitLabel?: string;
  readonly onSubmit: (payload: EntryFormPayload) => void;
  readonly onCancel?: () => void;
}

const selectClassName =
  "flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

function fallbackRange(): { readonly start: string; readonly end: string } {
  const now = new Date();
  const start = new Date(now.getTime());
  start.setMinutes(0, 0, 0);
  const end = new Date(start.getTime() + 3_600_000);
  return { start: start.toISOString(), end: end.toISOString() };
}

/** Create or edit an entry with local start/end inputs and project, task, tags and billable flag. */
export function EntryForm({
  initial,
  defaultStart,
  defaultEnd,
  projects,
  tasks,
  tags,
  timeZone,
  submitting = false,
  submitLabel,
  onSubmit,
  onCancel,
}: EntryFormProps) {
  const t = useTranslations("entries");
  const [values, setValues] = useState<EntryFormValues>(() => {
    if (initial !== undefined) return entryFormValuesFromDto(initial, timeZone);
    const range = fallbackRange();
    return emptyEntryFormValues(timeZone, defaultStart ?? range.start, defaultEnd ?? range.end);
  });
  const [errors, setErrors] = useState<Record<string, string>>({});

  const projectTasks = tasks.filter((task) => task.projectId === values.projectId);

  function errorProp(key: string): { readonly error?: string } {
    const error = errors[key];
    return error === undefined ? {} : { error: t(error) };
  }

  function setField<K extends keyof EntryFormValues>(key: K, value: EntryFormValues[K]): void {
    setValues((current) => ({ ...current, [key]: value }));
  }

  function submit(event: SyntheticEvent<HTMLFormElement>): void {
    event.preventDefault();
    const result = validateEntryFormValues(values, timeZone);
    if (!result.ok) {
      setErrors({ ...result.errors });
      return;
    }
    setErrors({});
    onSubmit(result.payload);
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <FormField label={t("fields.description")}>
        <Input
          name="entryDescription"
          value={values.description}
          maxLength={1000}
          placeholder={t("fields.descriptionPlaceholder")}
          onChange={(event) => {
            setField("description", event.target.value);
          }}
        />
      </FormField>

      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label={t("fields.project")}>
          <select
            name="entryProject"
            value={values.projectId}
            className={selectClassName}
            onChange={(event) => {
              const projectId = event.target.value;
              setValues((current) => ({
                ...current,
                projectId,
                taskId:
                  projectId !== "" &&
                  tasks.some((task) => task.id === current.taskId && task.projectId === projectId)
                    ? current.taskId
                    : "",
              }));
            }}
          >
            <option value="">{t("fields.noProject")}</option>
            {projects.map((project) => (
              <option key={project.id} value={project.id}>
                {project.name}
              </option>
            ))}
          </select>
        </FormField>
        <FormField label={t("fields.task")}>
          <select
            name="entryTask"
            value={values.taskId}
            disabled={values.projectId === ""}
            className={selectClassName}
            onChange={(event) => {
              setField("taskId", event.target.value);
            }}
          >
            <option value="">{t("fields.noTask")}</option>
            {projectTasks.map((task) => (
              <option key={task.id} value={task.id}>
                {task.name}
              </option>
            ))}
          </select>
        </FormField>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label={t("fields.startedAt")} required {...errorProp("startedAt")}>
          <Input
            type="datetime-local"
            step={1}
            name="entryStartedAt"
            value={values.startedAt}
            onChange={(event) => {
              setField("startedAt", event.target.value);
            }}
          />
        </FormField>
        <FormField
          label={t("fields.endedAt")}
          description={initial?.endedAt === null ? t("fields.endedAtHint") : undefined}
          {...errorProp("endedAt")}
        >
          <Input
            type="datetime-local"
            step={1}
            name="entryEndedAt"
            value={values.endedAt}
            onChange={(event) => {
              setField("endedAt", event.target.value);
            }}
          />
        </FormField>
      </div>

      {tags.length === 0 ? null : (
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium text-foreground">{t("fields.tags")}</legend>
          <div className="flex flex-wrap gap-3">
            {tags.map((tag) => (
              <label key={tag.id} className="flex items-center gap-1.5 text-sm">
                <input
                  type="checkbox"
                  checked={values.tagIds.includes(tag.id)}
                  onChange={(event) => {
                    setValues((current) => ({
                      ...current,
                      tagIds: event.target.checked
                        ? [...current.tagIds, tag.id]
                        : current.tagIds.filter((id) => id !== tag.id),
                    }));
                  }}
                />
                <span>{tag.name}</span>
              </label>
            ))}
          </div>
        </fieldset>
      )}

      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={values.billable}
          onChange={(event) => {
            setField("billable", event.target.checked);
          }}
        />
        <span>{t("fields.billable")}</span>
      </label>

      {Object.keys(errors).length === 0 ? null : (
        <p role="alert" className="text-sm font-medium text-destructive">
          {t("validation.fixErrors")}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" disabled={submitting}>
          {submitting ? t("actions.saving") : (submitLabel ?? t("actions.save"))}
        </Button>
        {onCancel === undefined ? null : (
          <Button type="button" variant="outline" onClick={onCancel}>
            {t("actions.cancel")}
          </Button>
        )}
      </div>
    </form>
  );
}
