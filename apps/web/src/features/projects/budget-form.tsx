"use client";

import { Button, FormField, Input } from "@fairhour/ui";
import { useTranslations } from "next-intl";
import { useState, type SyntheticEvent } from "react";

import { currencyOptions } from "./currencies";
import type { BudgetDto, BudgetPayload } from "./types";
import {
  budgetValuesFromDto,
  validateBudgetValues,
  type BudgetFormValues,
  type ValidationErrors,
} from "./validation";

const selectClassName =
  "flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

export interface BudgetFormProps {
  readonly projectId: string;
  readonly existing?: BudgetDto;
  readonly defaultCurrency: string;
  readonly submitting?: boolean;
  readonly removing?: boolean;
  readonly onSubmit: (payload: BudgetPayload) => void;
  readonly onRemove?: () => void;
}

/** Create or update the one active budget of a project. */
export function BudgetForm({
  projectId,
  existing,
  defaultCurrency,
  submitting = false,
  removing = false,
  onSubmit,
  onRemove,
}: BudgetFormProps) {
  const t = useTranslations("projects");
  const [values, setValues] = useState<BudgetFormValues>(() =>
    budgetValuesFromDto(existing, defaultCurrency),
  );
  const [errors, setErrors] = useState<ValidationErrors>({});

  function errorProp(key: string): { readonly error?: string } {
    const error = errors[key];
    return error === undefined ? {} : { error: t(error) };
  }

  function submit(event: SyntheticEvent<HTMLFormElement>): void {
    event.preventDefault();
    const result = validateBudgetValues(values, projectId);
    if (!result.ok) {
      setErrors(result.errors);
      return;
    }
    setErrors({});
    onSubmit(result.payload);
  }

  return (
    <form onSubmit={submit} className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-2">
        <FormField label={t("budget.kind")}>
          <select
            name="budgetKind"
            value={values.kind}
            className={selectClassName}
            onChange={(event) => {
              setValues({
                ...values,
                kind: event.target.value === "amount" ? "amount" : "hours",
              });
            }}
          >
            <option value="hours">{t("budget.kindHours")}</option>
            <option value="amount">{t("budget.kindAmount")}</option>
          </select>
        </FormField>

        {values.kind === "hours" ? (
          <FormField label={t("budget.hours")} required {...errorProp("hours")}>
            <Input
              name="budgetHours"
              inputMode="decimal"
              value={values.hours}
              onChange={(event) => {
                setValues({ ...values, hours: event.target.value });
              }}
            />
          </FormField>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            <FormField label={t("budget.amount")} required {...errorProp("amount")}>
              <Input
                name="budgetAmount"
                inputMode="decimal"
                value={values.amount}
                onChange={(event) => {
                  setValues({ ...values, amount: event.target.value });
                }}
              />
            </FormField>
            <FormField label={t("budget.currency")} {...errorProp("currency")}>
              <select
                name="budgetCurrency"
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
          </div>
        )}
      </div>

      <FormField
        label={t("budget.thresholds")}
        description={t("budget.thresholdsHint")}
        {...errorProp("thresholds")}
      >
        <Input
          name="budgetThresholds"
          value={values.thresholds}
          onChange={(event) => {
            setValues({ ...values, thresholds: event.target.value });
          }}
        />
      </FormField>

      <div className="flex flex-wrap items-center gap-2">
        <Button type="submit" size="sm" disabled={submitting}>
          {submitting ? t("budget.saving") : t("budget.save")}
        </Button>
        {existing === undefined || onRemove === undefined ? null : (
          <Button type="button" size="sm" variant="outline" disabled={removing} onClick={onRemove}>
            {t("budget.remove")}
          </Button>
        )}
      </div>
    </form>
  );
}
