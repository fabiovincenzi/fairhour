"use client";

import { Button, FormField, Input } from "@fairhour/ui";
import { useTranslations } from "next-intl";

import { parseDate } from "../entries/time";
import {
  defaultReportFilters,
  isReportGroupBy,
  presetRange,
  reportGroups,
  reportPeriods,
  type BillableFilter,
  type ReportFilters,
} from "./filters";
import type { FilterClient, FilterProject, FilterTag, FilterTask } from "./types";

const SELECT_CLASS =
  "flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground shadow-sm transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-not-allowed disabled:opacity-50";

export interface ReportFiltersProps {
  readonly filters: ReportFilters;
  readonly clients: readonly FilterClient[];
  readonly projects: readonly FilterProject[];
  readonly tasks: readonly FilterTask[];
  readonly tags: readonly FilterTag[];
  readonly today: string;
  readonly onChange: (filters: ReportFilters) => void;
}

/** The report period, grouping and dimension filters; every change goes back to the URL. */
export function ReportFiltersPanel({
  filters,
  clients,
  projects,
  tasks,
  tags,
  today,
  onChange,
}: ReportFiltersProps) {
  const t = useTranslations("reports");

  const visibleProjects =
    filters.clientId === null
      ? projects
      : projects.filter((project) => project.clientId === filters.clientId);
  const visibleTasks =
    filters.projectId === null
      ? tasks
      : tasks.filter((task) => task.projectId === filters.projectId);
  const invalidRange = filters.from > filters.to;

  function changePeriod(period: ReportFilters["period"]): void {
    if (period === "custom") {
      onChange({ ...filters, period });
      return;
    }
    onChange({ ...filters, period, ...presetRange(period, today) });
  }

  function changeClient(clientId: string): void {
    onChange({
      ...filters,
      clientId: clientId === "" ? null : clientId,
      projectId: null,
      taskId: null,
    });
  }

  function changeProject(projectId: string): void {
    onChange({
      ...filters,
      projectId: projectId === "" ? null : projectId,
      taskId: null,
    });
  }

  function changeDate(field: "from" | "to", value: string): void {
    if (parseDate(value) === null) return;
    onChange({ ...filters, period: "custom", [field]: value });
  }

  return (
    <section className="space-y-4 rounded-lg border border-border bg-card p-4">
      <h2 className="text-base font-semibold">{t("filters.title")}</h2>

      <div className="space-y-2">
        <span id="report-period-label" className="text-sm font-medium text-foreground">
          {t("filters.period")}
        </span>
        <div role="group" aria-labelledby="report-period-label" className="flex flex-wrap gap-2">
          {reportPeriods.map((period) => (
            <Button
              key={period}
              type="button"
              size="sm"
              variant={filters.period === period ? "default" : "outline"}
              aria-pressed={filters.period === period}
              onClick={() => {
                changePeriod(period);
              }}
            >
              {t(`filters.${period}`)}
            </Button>
          ))}
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <FormField label={t("filters.from")}>
          <Input
            type="date"
            value={filters.from}
            onChange={(event) => {
              changeDate("from", event.target.value);
            }}
          />
        </FormField>
        <FormField label={t("filters.to")}>
          <Input
            type="date"
            value={filters.to}
            onChange={(event) => {
              changeDate("to", event.target.value);
            }}
          />
        </FormField>
        <FormField label={t("filters.groupBy")}>
          <select
            className={SELECT_CLASS}
            value={filters.groupBy}
            onChange={(event) => {
              if (isReportGroupBy(event.target.value)) {
                onChange({ ...filters, groupBy: event.target.value });
              }
            }}
          >
            {reportGroups.map((group) => (
              <option key={group} value={group}>
                {t(`groups.${group}`)}
              </option>
            ))}
          </select>
        </FormField>
        <FormField label={t("filters.client")}>
          <select
            className={SELECT_CLASS}
            value={filters.clientId ?? ""}
            onChange={(event) => {
              changeClient(event.target.value);
            }}
          >
            <option value="">{t("filters.allClients")}</option>
            {clients.map((client) => (
              <option key={client.id} value={client.id}>
                {client.name}
              </option>
            ))}
          </select>
        </FormField>
        <FormField label={t("filters.project")}>
          <select
            className={SELECT_CLASS}
            value={filters.projectId ?? ""}
            onChange={(event) => {
              changeProject(event.target.value);
            }}
          >
            <option value="">{t("filters.allProjects")}</option>
            {visibleProjects.map((project) => (
              <option key={project.id} value={project.id}>
                {project.name}
              </option>
            ))}
          </select>
        </FormField>
        <FormField label={t("filters.task")}>
          <select
            className={SELECT_CLASS}
            value={filters.taskId ?? ""}
            onChange={(event) => {
              const taskId = event.target.value;
              onChange({ ...filters, taskId: taskId === "" ? null : taskId });
            }}
          >
            <option value="">{t("filters.allTasks")}</option>
            {visibleTasks.map((task) => (
              <option key={task.id} value={task.id}>
                {task.name}
              </option>
            ))}
          </select>
        </FormField>
        <FormField label={t("filters.billable")}>
          <select
            className={SELECT_CLASS}
            value={filters.billable}
            onChange={(event) => {
              const billable: BillableFilter =
                event.target.value === "billable"
                  ? "billable"
                  : event.target.value === "nonBillable"
                    ? "nonBillable"
                    : "all";
              onChange({ ...filters, billable });
            }}
          >
            <option value="all">{t("filters.allBillable")}</option>
            <option value="billable">{t("filters.billableOnly")}</option>
            <option value="nonBillable">{t("filters.nonBillableOnly")}</option>
          </select>
        </FormField>
      </div>

      {tags.length === 0 ? null : (
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium text-foreground">{t("filters.tags")}</legend>
          <div className="flex flex-wrap gap-3">
            {tags.map((tag) => (
              <label key={tag.id} className="flex items-center gap-1.5 text-sm">
                <input
                  type="checkbox"
                  checked={filters.tagIds.includes(tag.id)}
                  onChange={(event) => {
                    const tagIds = event.target.checked
                      ? [...filters.tagIds, tag.id]
                      : filters.tagIds.filter((id) => id !== tag.id);
                    onChange({ ...filters, tagIds });
                  }}
                />
                <span>{tag.name}</span>
              </label>
            ))}
          </div>
        </fieldset>
      )}

      {invalidRange ? (
        <p role="alert" className="text-sm font-medium text-destructive">
          {t("filters.invalidRange")}
        </p>
      ) : null}

      <div>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          onClick={() => {
            onChange(defaultReportFilters(today));
          }}
        >
          {t("filters.reset")}
        </Button>
      </div>
    </section>
  );
}
