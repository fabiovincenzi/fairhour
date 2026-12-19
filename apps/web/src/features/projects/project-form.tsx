"use client";

import { Button, FormField, Input, Textarea } from "@fairhour/ui";
import { useTranslations } from "next-intl";
import { useState, type SyntheticEvent } from "react";

import { currencyOptions } from "./currencies";
import type {
  BillingMode,
  ClientDto,
  ProjectDto,
  ProjectPayload,
  RoundingDirection,
  RoundingKind,
  RoundingScope,
} from "./types";
import {
  emptyProjectValues,
  projectValuesFromDto,
  validateProjectValues,
  type ProjectFormValues,
  type ValidationErrors,
} from "./validation";

const selectClassName =
  "flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

function parseBillingMode(value: string): BillingMode {
  if (value === "fixed") return "fixed";
  if (value === "day-rate") return "day-rate";
  return "hourly";
}

function parseRoundingKind(value: string): RoundingKind {
  return value === "step" ? "step" : "none";
}

function parseRoundingDirection(value: string): RoundingDirection | "" {
  if (value === "up" || value === "nearest" || value === "down") return value;
  return "";
}

function parseRoundingScope(value: string): RoundingScope {
  return value === "line" ? "line" : "entry";
}

export interface ProjectFormProps {
  readonly clients: readonly ClientDto[];
  readonly initial?: ProjectDto;
  readonly defaultClient?: ClientDto;
  readonly submitting?: boolean;
  readonly onSubmit: (payload: ProjectPayload) => void;
  readonly onCancel?: () => void;
}

/** Create or edit a project, including fixed-price and day-rate billing. */
export function ProjectForm({
  clients,
  initial,
  defaultClient,
  submitting = false,
  onSubmit,
  onCancel,
}: ProjectFormProps) {
  const t = useTranslations("projects");
  const [values, setValues] = useState<ProjectFormValues>(() =>
    initial === undefined
      ? emptyProjectValues(defaultClient ?? clients[0])
      : projectValuesFromDto(initial),
  );
  const [errors, setErrors] = useState<ValidationErrors>({});

  function errorProp(key: string): { readonly error?: string } {
    const error = errors[key];
    return error === undefined ? {} : { error: t(error) };
  }

  function submit(event: SyntheticEvent<HTMLFormElement>): void {
    event.preventDefault();
    const result = validateProjectValues(values);
    if (!result.ok) {
      setErrors(result.errors);
      return;
    }
    setErrors({});
    onSubmit(result.payload);
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <FormField label={t("fields.client")} required {...errorProp("clientId")}>
        <select
          name="projectClient"
          value={values.clientId}
          className={selectClassName}
          onChange={(event) => {
            const clientId = event.target.value;
            const client = clients.find((item) => item.id === clientId);
            setValues({
              ...values,
              clientId,
              ...(client === undefined || initial !== undefined
                ? {}
                : { currency: client.currency }),
            });
          }}
        >
          <option value="" disabled>
            {t("fields.selectClient")}
          </option>
          {clients.map((client) => (
            <option key={client.id} value={client.id}>
              {client.name}
            </option>
          ))}
        </select>
      </FormField>

      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label={t("fields.name")} required {...errorProp("name")}>
          <Input
            name="projectName"
            value={values.name}
            maxLength={120}
            onChange={(event) => {
              setValues({ ...values, name: event.target.value });
            }}
          />
        </FormField>
        <FormField label={t("fields.code")} {...errorProp("code")}>
          <Input
            name="projectCode"
            value={values.code}
            maxLength={120}
            onChange={(event) => {
              setValues({ ...values, code: event.target.value });
            }}
          />
        </FormField>
      </div>

      <FormField label={t("fields.description")}>
        <Textarea
          name="projectDescription"
          value={values.description}
          onChange={(event) => {
            setValues({ ...values, description: event.target.value });
          }}
        />
      </FormField>

      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label={t("fields.currency")} {...errorProp("currency")}>
          <select
            name="projectCurrency"
            value={values.currency}
            className={selectClassName}
            onChange={(event) => {
              setValues({ ...values, currency: event.target.value });
            }}
          >
            {currencyOptions(values.currency).map((code) => (
              <option key={code} value={code}>
                {code}
              </option>
            ))}
          </select>
        </FormField>
        <FormField label={t("fields.billingMode")}>
          <select
            name="projectBillingMode"
            value={values.billingMode}
            className={selectClassName}
            onChange={(event) => {
              const billingMode = parseBillingMode(event.target.value);
              setValues({
                ...values,
                billingMode,
                ...(billingMode === "day-rate" && values.hoursPerDay === ""
                  ? { hoursPerDay: "8", halfDayMaxHours: "4" }
                  : {}),
              });
            }}
          >
            <option value="hourly">{t("billingMode.hourly")}</option>
            <option value="fixed">{t("billingMode.fixed")}</option>
            <option value="day-rate">{t("billingMode.day-rate")}</option>
          </select>
        </FormField>
      </div>

      {values.billingMode === "fixed" ? (
        <FormField label={t("fields.fixedAmount")} required {...errorProp("fixedAmount")}>
          <Input
            name="projectFixedAmount"
            inputMode="decimal"
            value={values.fixedAmount}
            onChange={(event) => {
              setValues({ ...values, fixedAmount: event.target.value });
            }}
          />
        </FormField>
      ) : null}

      {values.billingMode === "day-rate" ? (
        <div className="grid gap-4 sm:grid-cols-2">
          <FormField label={t("fields.hoursPerDay")} required {...errorProp("hoursPerDay")}>
            <Input
              name="projectHoursPerDay"
              inputMode="decimal"
              value={values.hoursPerDay}
              onChange={(event) => {
                setValues({ ...values, hoursPerDay: event.target.value });
              }}
            />
          </FormField>
          <FormField label={t("fields.halfDayMaxHours")} required {...errorProp("halfDayMaxHours")}>
            <Input
              name="projectHalfDayMaxHours"
              inputMode="decimal"
              value={values.halfDayMaxHours}
              onChange={(event) => {
                setValues({ ...values, halfDayMaxHours: event.target.value });
              }}
            />
          </FormField>
        </div>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-3">
        <FormField label={t("fields.roundingKind")} {...errorProp("roundingKind")}>
          <select
            name="projectRoundingKind"
            value={values.roundingKind}
            className={selectClassName}
            onChange={(event) => {
              const roundingKind = parseRoundingKind(event.target.value);
              setValues({
                ...values,
                roundingKind,
                ...(roundingKind === "step" && values.roundingDirection === ""
                  ? { roundingDirection: "up" }
                  : {}),
              });
            }}
          >
            <option value="none">{t("roundingKind.none")}</option>
            <option value="step">{t("roundingKind.step")}</option>
          </select>
        </FormField>
        {values.roundingKind === "step" ? (
          <>
            <FormField label={t("fields.roundingMinutes")}>
              <select
                name="projectRoundingMinutes"
                value={values.roundingMinutes}
                className={selectClassName}
                onChange={(event) => {
                  setValues({ ...values, roundingMinutes: event.target.value });
                }}
              >
                {[
                  { value: "6", count: 6 },
                  { value: "15", count: 15 },
                  { value: "30", count: 30 },
                ].map(({ value, count }) => (
                  <option key={value} value={value}>
                    {t("fields.minutes", { count })}
                  </option>
                ))}
              </select>
            </FormField>
            <FormField label={t("fields.roundingDirection")}>
              <select
                name="projectRoundingDirection"
                value={values.roundingDirection}
                className={selectClassName}
                onChange={(event) => {
                  setValues({
                    ...values,
                    roundingDirection: parseRoundingDirection(event.target.value),
                  });
                }}
              >
                <option value="" disabled>
                  {t("fields.selectDirection")}
                </option>
                <option value="up">{t("roundingDirection.up")}</option>
                <option value="nearest">{t("roundingDirection.nearest")}</option>
                <option value="down">{t("roundingDirection.down")}</option>
              </select>
            </FormField>
          </>
        ) : null}
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <FormField label={t("fields.roundingScope")}>
          <select
            name="projectRoundingScope"
            value={values.roundingScope}
            className={selectClassName}
            onChange={(event) => {
              setValues({
                ...values,
                roundingScope: parseRoundingScope(event.target.value),
              });
            }}
          >
            <option value="entry">{t("roundingScope.entry")}</option>
            <option value="line">{t("roundingScope.line")}</option>
          </select>
        </FormField>
        <FormField label={t("fields.startsOn")}>
          <Input
            type="date"
            name="projectStartsOn"
            value={values.startsOn}
            onChange={(event) => {
              setValues({ ...values, startsOn: event.target.value });
            }}
          />
        </FormField>
        <FormField label={t("fields.endsOn")} {...errorProp("endsOn")}>
          <Input
            type="date"
            name="projectEndsOn"
            value={values.endsOn}
            onChange={(event) => {
              setValues({ ...values, endsOn: event.target.value });
            }}
          />
        </FormField>
      </div>

      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={values.isBillable}
          onChange={(event) => {
            setValues({ ...values, isBillable: event.target.checked });
          }}
        />
        <span>{t("fields.isBillable")}</span>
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
