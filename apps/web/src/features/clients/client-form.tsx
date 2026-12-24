"use client";

import { CURRENCY_CODES } from "@fairhour/money";
import { Button, FormField, Input, Textarea } from "@fairhour/ui";
import { useLocale, useTranslations } from "next-intl";
import { useMemo, useState, type SyntheticEvent } from "react";

import {
  BILLING_MODES,
  CLIENT_KINDS,
  ROUNDING_DIRECTIONS,
  ROUNDING_KINDS,
  ROUNDING_MINUTES,
  ROUNDING_SCOPES,
  rateUnitForBillingMode,
  validateClientForm,
  type BillingMode,
  type ClientFormField,
  type ClientFormPayload,
  type ClientFormValues,
} from "./client-form-model";
import { CurrencyPreview } from "./currency-preview";

const selectClassName =
  "flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50";

export interface ClientFormProps {
  readonly mode: "create" | "edit";
  readonly initialValues: ClientFormValues;
  readonly pending: boolean;
  readonly onSubmit: (payload: ClientFormPayload, defaultRate: string | null) => void;
  readonly onCancel: () => void;
}

export function ClientForm({ mode, initialValues, pending, onSubmit, onCancel }: ClientFormProps) {
  const t = useTranslations("clients");
  const locale = useLocale();
  const [values, setValues] = useState(initialValues);
  const [errors, setErrors] = useState<ReadonlySet<ClientFormField>>(new Set());
  const currencyNames = useMemo(
    () => new Intl.DisplayNames([locale], { type: "currency" }),
    [locale],
  );

  function errorProps(field: ClientFormField): { readonly error?: string } {
    return errors.has(field) ? { error: t("validationInvalid") } : {};
  }

  function update<K extends ClientFormField>(field: K, value: ClientFormValues[K]): void {
    setValues((current) => ({ ...current, [field]: value }));
  }

  function changeBillingMode(billingMode: BillingMode): void {
    setValues((current) => ({
      ...current,
      billingMode,
      defaultRate:
        rateUnitForBillingMode(current.billingMode) === rateUnitForBillingMode(billingMode)
          ? current.defaultRate
          : "",
    }));
  }

  function submit(event: SyntheticEvent<HTMLFormElement>): void {
    event.preventDefault();
    const result = validateClientForm(values);
    if (!result.ok) {
      setErrors(result.fields);
      return;
    }
    setErrors(new Set());
    onSubmit(result.payload, result.defaultRate);
  }

  const rateUnit = rateUnitForBillingMode(values.billingMode);
  const defaultRateLabel =
    rateUnit === "hour"
      ? `${t("defaultRateHour")} (${values.currency})`
      : rateUnit === "day"
        ? `${t("defaultRateDay")} (${values.currency})`
        : null;

  return (
    <section className="max-w-3xl space-y-4" aria-labelledby="client-form-heading">
      <header className="space-y-1">
        <h2 id="client-form-heading" className="text-lg font-semibold">
          {mode === "create" ? t("newTitle") : t("editTitle")}
        </h2>
        <p className="text-sm text-muted-foreground">
          {mode === "create" ? t("newDescription") : t("editDescription")}
        </p>
      </header>

      <form onSubmit={submit} noValidate className="space-y-6">
        {errors.size > 0 ? (
          <p role="alert" className="text-sm font-medium text-destructive">
            {t("formInvalid")}
          </p>
        ) : null}

        <fieldset className="space-y-4">
          <legend className="text-base font-semibold">{t("sections.general")}</legend>
          <FormField label={t("name")} required {...errorProps("name")}>
            <Input
              name="name"
              value={values.name}
              maxLength={120}
              autoComplete="organization"
              onChange={(event) => {
                update("name", event.target.value);
              }}
            />
          </FormField>
          <FormField label={t("legalName")} {...errorProps("legalName")}>
            <Input
              name="legalName"
              value={values.legalName}
              maxLength={200}
              autoComplete="organization"
              onChange={(event) => {
                update("legalName", event.target.value);
              }}
            />
          </FormField>
          <FormField label={t("kindLabel")} {...errorProps("kind")}>
            <select
              name="kind"
              className={selectClassName}
              value={values.kind}
              onChange={(event) => {
                const next = event.target.value;
                const kind = CLIENT_KINDS.find((item) => item === next);
                if (kind !== undefined) update("kind", kind);
              }}
            >
              {CLIENT_KINDS.map((kind) => (
                <option key={kind} value={kind}>
                  {t(`kindOptions.${kind}`)}
                </option>
              ))}
            </select>
          </FormField>
          <FormField
            label={t("country")}
            description={t("countryHint")}
            required
            {...errorProps("country")}
          >
            <Input
              name="country"
              value={values.country}
              maxLength={2}
              autoComplete="country"
              autoCapitalize="characters"
              onChange={(event) => {
                update("country", event.target.value.toUpperCase());
              }}
            />
          </FormField>
        </fieldset>

        <fieldset className="space-y-4">
          <legend className="text-base font-semibold">{t("sections.contact")}</legend>
          <FormField label={t("email")} {...errorProps("email")}>
            <Input
              name="email"
              type="email"
              value={values.email}
              maxLength={320}
              autoComplete="email"
              onChange={(event) => {
                update("email", event.target.value);
              }}
            />
          </FormField>
          <FormField label={t("phone")} {...errorProps("phone")}>
            <Input
              name="phone"
              type="tel"
              value={values.phone}
              maxLength={60}
              autoComplete="tel"
              onChange={(event) => {
                update("phone", event.target.value);
              }}
            />
          </FormField>
        </fieldset>

        <fieldset className="space-y-4">
          <legend className="text-base font-semibold">{t("sections.address")}</legend>
          <FormField label={t("addressLine1")} {...errorProps("addressLine1")}>
            <Input
              name="addressLine1"
              value={values.addressLine1}
              maxLength={200}
              autoComplete="address-line1"
              onChange={(event) => {
                update("addressLine1", event.target.value);
              }}
            />
          </FormField>
          <FormField label={t("addressLine2")} {...errorProps("addressLine2")}>
            <Input
              name="addressLine2"
              value={values.addressLine2}
              maxLength={200}
              autoComplete="address-line2"
              onChange={(event) => {
                update("addressLine2", event.target.value);
              }}
            />
          </FormField>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label={t("postalCode")} {...errorProps("postalCode")}>
              <Input
                name="postalCode"
                value={values.postalCode}
                maxLength={20}
                autoComplete="postal-code"
                onChange={(event) => {
                  update("postalCode", event.target.value);
                }}
              />
            </FormField>
            <FormField label={t("city")} {...errorProps("city")}>
              <Input
                name="city"
                value={values.city}
                maxLength={120}
                autoComplete="address-level2"
                onChange={(event) => {
                  update("city", event.target.value);
                }}
              />
            </FormField>
          </div>
          <FormField label={t("province")} {...errorProps("province")}>
            <Input
              name="province"
              value={values.province}
              maxLength={120}
              autoComplete="address-level1"
              onChange={(event) => {
                update("province", event.target.value);
              }}
            />
          </FormField>
        </fieldset>

        <fieldset className="space-y-4">
          <legend className="text-base font-semibold">{t("sections.invoicing")}</legend>
          <FormField label={t("vatId")} {...errorProps("vatId")}>
            <Input
              name="vatId"
              value={values.vatId}
              maxLength={60}
              onChange={(event) => {
                update("vatId", event.target.value);
              }}
            />
          </FormField>
          <FormField label={t("taxCode")} {...errorProps("taxCode")}>
            <Input
              name="taxCode"
              value={values.taxCode}
              maxLength={60}
              onChange={(event) => {
                update("taxCode", event.target.value);
              }}
            />
          </FormField>
          <FormField label={t("pec")} {...errorProps("pec")}>
            <Input
              name="pec"
              type="email"
              value={values.pec}
              maxLength={320}
              onChange={(event) => {
                update("pec", event.target.value);
              }}
            />
          </FormField>
          <FormField label={t("sdiCode")} {...errorProps("sdiCode")}>
            <Input
              name="sdiCode"
              value={values.sdiCode}
              maxLength={16}
              onChange={(event) => {
                update("sdiCode", event.target.value);
              }}
            />
          </FormField>
          <div className="space-y-2">
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                name="isWithholdingAgent"
                checked={values.isWithholdingAgent}
                onChange={(event) => {
                  update("isWithholdingAgent", event.target.checked);
                }}
              />
              <span>{t("isWithholdingAgent")}</span>
            </label>
            <p className="text-sm text-muted-foreground">{t("isWithholdingAgentHint")}</p>
          </div>
        </fieldset>

        <fieldset className="space-y-4">
          <legend className="text-base font-semibold">{t("sections.billing")}</legend>
          <FormField
            label={t("currency.label")}
            description={t("currencyHint")}
            required
            {...errorProps("currency")}
          >
            <select
              name="currency"
              className={selectClassName}
              value={values.currency}
              onChange={(event) => {
                update("currency", event.target.value);
              }}
            >
              {CURRENCY_CODES.map((code) => {
                const name = currencyNames.of(code);
                return (
                  <option key={code} value={code}>
                    {name === undefined || name === code ? code : `${code} — ${name}`}
                  </option>
                );
              })}
            </select>
          </FormField>

          <CurrencyPreview currency={values.currency} />

          <FormField
            label={t("billingModeLabel")}
            description={t("billingModeHint")}
            {...errorProps("billingMode")}
          >
            <select
              name="billingMode"
              className={selectClassName}
              value={values.billingMode}
              onChange={(event) => {
                const next = BILLING_MODES.find((item) => item === event.target.value);
                if (next !== undefined) changeBillingMode(next);
              }}
            >
              {BILLING_MODES.map((mode) => (
                <option key={mode} value={mode}>
                  {t(`billingModeOptions.${mode}`)}
                </option>
              ))}
            </select>
          </FormField>

          {values.billingMode === "fixed" ? (
            <FormField
              label={t("fixedAmount")}
              description={t("fixedAmountHint", { currency: values.currency })}
              required
              {...errorProps("fixedAmount")}
            >
              <Input
                name="fixedAmount"
                inputMode="decimal"
                value={values.fixedAmount}
                onChange={(event) => {
                  update("fixedAmount", event.target.value);
                }}
              />
            </FormField>
          ) : null}

          {values.billingMode === "day-rate" ? (
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField label={t("hoursPerDay")} required {...errorProps("hoursPerDay")}>
                <Input
                  name="hoursPerDay"
                  inputMode="decimal"
                  value={values.hoursPerDay}
                  onChange={(event) => {
                    update("hoursPerDay", event.target.value);
                  }}
                />
              </FormField>
              <FormField label={t("halfDayMaxHours")} required {...errorProps("halfDayMaxHours")}>
                <Input
                  name="halfDayMaxHours"
                  inputMode="decimal"
                  value={values.halfDayMaxHours}
                  onChange={(event) => {
                    update("halfDayMaxHours", event.target.value);
                  }}
                />
              </FormField>
            </div>
          ) : null}

          {defaultRateLabel === null ? null : (
            <FormField
              label={defaultRateLabel}
              description={t("defaultRateHint")}
              {...errorProps("defaultRate")}
            >
              <Input
                name="defaultRate"
                inputMode="decimal"
                value={values.defaultRate}
                onChange={(event) => {
                  update("defaultRate", event.target.value);
                }}
              />
            </FormField>
          )}

          <FormField
            label={t("roundingKindLabel")}
            description={t("roundingKindHint")}
            {...errorProps("roundingKind")}
          >
            <select
              name="roundingKind"
              className={selectClassName}
              value={values.roundingKind}
              onChange={(event) => {
                const next = ROUNDING_KINDS.find((item) => item === event.target.value);
                if (next !== undefined) update("roundingKind", next);
              }}
            >
              {ROUNDING_KINDS.map((kind) => (
                <option key={kind} value={kind}>
                  {t(`roundingKindOptions.${kind}`)}
                </option>
              ))}
            </select>
          </FormField>

          {values.roundingKind === "step" ? (
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField label={t("roundingMinutes")} required {...errorProps("roundingMinutes")}>
                <select
                  name="roundingMinutes"
                  className={selectClassName}
                  value={values.roundingMinutes}
                  onChange={(event) => {
                    update("roundingMinutes", event.target.value);
                  }}
                >
                  <option value="">{t("selectPlaceholder")}</option>
                  {ROUNDING_MINUTES.map((minutes) => (
                    <option key={minutes} value={String(minutes)}>
                      {t("roundingMinutesOption", { minutes })}
                    </option>
                  ))}
                </select>
              </FormField>
              <FormField
                label={t("roundingDirection")}
                required
                {...errorProps("roundingDirection")}
              >
                <select
                  name="roundingDirection"
                  className={selectClassName}
                  value={values.roundingDirection}
                  onChange={(event) => {
                    update("roundingDirection", event.target.value);
                  }}
                >
                  <option value="">{t("selectPlaceholder")}</option>
                  {ROUNDING_DIRECTIONS.map((direction) => (
                    <option key={direction} value={direction}>
                      {t(`roundingDirectionOptions.${direction}`)}
                    </option>
                  ))}
                </select>
              </FormField>
            </div>
          ) : null}

          <FormField label={t("roundingScope")} {...errorProps("roundingScope")}>
            <select
              name="roundingScope"
              className={selectClassName}
              value={values.roundingScope}
              onChange={(event) => {
                const next = ROUNDING_SCOPES.find((item) => item === event.target.value);
                if (next !== undefined) update("roundingScope", next);
              }}
            >
              {ROUNDING_SCOPES.map((scope) => (
                <option key={scope} value={scope}>
                  {t(`roundingScopeOptions.${scope}`)}
                </option>
              ))}
            </select>
          </FormField>

          <FormField label={t("paymentTermsDays")} {...errorProps("paymentTermsDays")}>
            <Input
              name="paymentTermsDays"
              type="number"
              min={0}
              step={1}
              value={values.paymentTermsDays}
              onChange={(event) => {
                update("paymentTermsDays", event.target.value);
              }}
            />
          </FormField>

          <FormField label={t("notes")} {...errorProps("notes")}>
            <Textarea
              name="notes"
              value={values.notes}
              maxLength={2000}
              onChange={(event) => {
                update("notes", event.target.value);
              }}
            />
          </FormField>
        </fieldset>

        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" disabled={pending}>
            {pending
              ? mode === "create"
                ? t("creating")
                : t("saving")
              : mode === "create"
                ? t("create")
                : t("save")}
          </Button>
          <Button type="button" variant="outline" onClick={onCancel} disabled={pending}>
            {t("cancel")}
          </Button>
        </div>
      </form>
    </section>
  );
}
