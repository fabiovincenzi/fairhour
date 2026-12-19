"use client";

import { Button, FormField, Input, Textarea } from "@fairhour/ui";
import { useTranslations } from "next-intl";
import { useState, type SyntheticEvent } from "react";

import type { TaskDto, TaskPayload } from "./types";
import {
  emptyTaskValues,
  taskValuesFromDto,
  validateTaskValues,
  type TaskFormValues,
  type ValidationErrors,
} from "./validation";

export interface TaskFormProps {
  readonly projectId: string;
  readonly initial?: TaskDto;
  readonly nextPosition: number;
  readonly submitting?: boolean;
  readonly onSubmit: (payload: TaskPayload) => void;
  readonly onCancel?: () => void;
}

/** Create or edit a task inside a project. */
export function TaskForm({
  projectId,
  initial,
  nextPosition,
  submitting = false,
  onSubmit,
  onCancel,
}: TaskFormProps) {
  const t = useTranslations("projects");
  const [values, setValues] = useState<TaskFormValues>(() =>
    initial === undefined ? emptyTaskValues(nextPosition) : taskValuesFromDto(initial),
  );
  const [errors, setErrors] = useState<ValidationErrors>({});

  function errorProp(key: string): { readonly error?: string } {
    const error = errors[key];
    return error === undefined ? {} : { error: t(error) };
  }

  function submit(event: SyntheticEvent<HTMLFormElement>): void {
    event.preventDefault();
    const result = validateTaskValues(values, projectId, initial);
    if (!result.ok) {
      setErrors(result.errors);
      return;
    }
    setErrors({});
    onSubmit(result.payload);
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <FormField label={t("tasks.name")} required {...errorProp("name")}>
        <Input
          name="taskName"
          value={values.name}
          maxLength={120}
          onChange={(event) => {
            setValues({ ...values, name: event.target.value });
          }}
        />
      </FormField>

      <FormField label={t("tasks.descriptionLabel")}>
        <Textarea
          name="taskDescription"
          value={values.description}
          onChange={(event) => {
            setValues({ ...values, description: event.target.value });
          }}
        />
      </FormField>

      <FormField
        label={t("tasks.estimate")}
        description={t("tasks.estimateHint")}
        {...errorProp("estimateHours")}
      >
        <Input
          name="taskEstimate"
          inputMode="decimal"
          value={values.estimateHours}
          onChange={(event) => {
            setValues({ ...values, estimateHours: event.target.value });
          }}
        />
      </FormField>

      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={values.isBillable}
          onChange={(event) => {
            setValues({ ...values, isBillable: event.target.checked });
          }}
        />
        <span>{t("tasks.billable")}</span>
      </label>

      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" disabled={submitting}>
          {submitting ? t("saving") : t("save")}
        </Button>
        {onCancel === undefined ? null : (
          <Button type="button" variant="outline" onClick={onCancel}>
            {t("cancel")}
          </Button>
        )}
      </div>
    </form>
  );
}
