"use client";

import { Button, FormField, Input } from "@fairhour/ui";
import { useTranslations } from "next-intl";
import { useState, type SyntheticEvent } from "react";

import { currencyOptions } from "./currencies";
import type { RateDto, RatePayload, RateUnit } from "./types";
import {
  rateValuesFromDto,
  validateRateValues,
  type RateFormValues,
  type RateTarget,
  type ValidationErrors,
} from "./validation";

const selectClassName =
  "flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

function parseUnit(value: string): RateUnit {
  return value === "day" ? "day" : "hour";
}

export interface RateFormProps {
  readonly target: RateTarget;
  readonly existing?: RateDto;
  readonly defaultCurrency: string;
  readonly defaultUnit: RateUnit;
  readonly submitting?: boolean;
  readonly onSubmit: (payload: RatePayload) => void;
  readonly onCancel?: () => void;
}

/** A small form to override the rate on a project or a task. */
export function RateForm({
  target,
  existing,
  defaultCurrency,
  defaultUnit,
  submitting = false,
  onSubmit,
  onCancel,
}: RateFormProps) {
  const t = useTranslations("projects");
  const [values, setValues] = useState<RateFormValues>(() =>
    rateValuesFromDto(existing, defaultCurrency, defaultUnit),
  );
  const [errors, setErrors] = useState<ValidationErrors>({});

  function errorProp(key: string): { readonly error?: string } {
    const error = errors[key];
    return error === undefined ? {} : { error: t(error) };
  }

  function submit(event: SyntheticEvent<HTMLFormElement>): void {
    event.preventDefault();
    const result = validateRateValues(values, target);
    if (!result.ok) {
      setErrors(result.errors);
      return;
    }
    setErrors({});
    onSubmit(result.payload);
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-3">
        <FormField label={t("rate.amount")} required {...errorProp("amount")}>
          <Input
            name="rateAmount"
            inputMode="decimal"
            value={values.amount}
            onChange={(event) => {
              setValues({ ...values, amount: event.target.value });
            }}
          />
        </FormField>
        <FormField label={t("rate.currency")} {...errorProp("currency")}>
          <select
            name="rateCurrency"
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
        <FormField label={t("rate.unit")}>
          <select
            name="rateUnit"
            value={values.unit}
            className={selectClassName}
            onChange={(event) => {
              setValues({ ...values, unit: parseUnit(event.target.value) });
            }}
          >
            <option value="hour">{t("rate.unitHour")}</option>
            <option value="day">{t("rate.unitDay")}</option>
          </select>
        </FormField>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" size="sm" disabled={submitting}>
          {submitting ? t("rate.saving") : t("rate.save")}
        </Button>
        {onCancel === undefined ? null : (
          <Button type="button" size="sm" variant="outline" onClick={onCancel}>
            {t("rate.cancel")}
          </Button>
        )}
      </div>
    </form>
  );
}
