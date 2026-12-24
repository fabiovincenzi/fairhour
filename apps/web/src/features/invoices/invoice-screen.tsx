"use client";

import type { AppRouter } from "@fairhour/api";
import { Button, EmptyState, FormField, Input } from "@fairhour/ui";
import { useMutation, useQuery } from "@tanstack/react-query";
import type { inferRouterOutputs } from "@trpc/server";
import { useLocale, useTimeZone, useTranslations } from "next-intl";
import { useMemo, useState } from "react";

import { CardListSkeleton, FormSkeleton } from "@/components/loading-skeletons";
import { localDateOfInstant } from "../entries/time";
import { FatturaPaDownload } from "./fatturapa/fatturapa-download";
import { InvoiceResults } from "./invoice-results";
import {
  buildPreviewInput,
  defaultInvoiceForm,
  foreignCurrenciesFor,
  isFormReady,
  prepareExchangeRates,
  readComputation,
  readDraftLines,
  readFormatted,
  type ExchangeRateInputState,
  type ExchangeRateValues,
  type InvoiceFormState,
} from "./model";
import { useTRPC } from "../../lib/trpc/client";
import { TrpcErrorToasts } from "../../lib/trpc/error-toast";

const SELECT_CLASS =
  "flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground shadow-sm transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-not-allowed disabled:opacity-50";

type PreviewData = inferRouterOutputs<AppRouter>["invoices"]["preview"];
type SavedInvoice = inferRouterOutputs<AppRouter>["invoices"]["save"];

/** Pick a client and period, preview the computation and save an immutable snapshot. */
export function InvoiceScreen() {
  const t = useTranslations("invoices");
  const locale = useLocale();
  const timeZone = useTimeZone() ?? "UTC";
  const trpc = useTRPC();
  const today = localDateOfInstant(new Date().toISOString(), timeZone);

  const [form, setForm] = useState<InvoiceFormState>(() => defaultInvoiceForm(today));
  const [exchangeValues, setExchangeValues] = useState<ExchangeRateValues>({});
  const [saved, setSaved] = useState<SavedInvoice | null>(null);

  const clientsQuery = useQuery(trpc.clients.list.queryOptions({ limit: 200 }));
  const projectsQuery = useQuery(
    trpc.projects.list.queryOptions({ limit: 200, includeArchived: true }),
  );
  const tasksQuery = useQuery(trpc.tasks.list.queryOptions({ limit: 200, includeArchived: true }));
  const ratesQuery = useQuery(trpc.rates.list.queryOptions({ limit: 200 }));
  const taxProfileQuery = useQuery(trpc.taxProfiles.get.queryOptions({}));

  const clients = clientsQuery.data?.items ?? [];
  const selectedClient = clients.find((client) => client.id === form.clientId);
  const foreignCurrencies = useMemo(
    () =>
      selectedClient === undefined
        ? []
        : foreignCurrenciesFor({
            client: selectedClient,
            projects: projectsQuery.data?.items ?? [],
            tasks: tasksQuery.data?.items ?? [],
            rates: ratesQuery.data ?? [],
          }),
    [selectedClient, projectsQuery.data?.items, tasksQuery.data?.items, ratesQuery.data],
  );

  const exchangeResult = useMemo(
    () => prepareExchangeRates(foreignCurrencies, exchangeValues, form.issueDate),
    [foreignCurrencies, exchangeValues, form.issueDate],
  );
  const formReady = isFormReady(form);
  const exchangeReady = exchangeResult.ok;
  const previewInput = useMemo(
    () => buildPreviewInput(form, timeZone, exchangeResult.ok ? exchangeResult.exchangeRates : []),
    [form, timeZone, exchangeResult],
  );
  const previewQuery = useQuery(
    trpc.invoices.preview.queryOptions(previewInput, {
      enabled: formReady && exchangeReady,
    }),
  );
  const save = useMutation(trpc.invoices.save.mutationOptions());

  const preview: PreviewData | undefined = previewQuery.data;
  const formatted = useMemo(
    () => readFormatted(preview?.formatted, locale),
    [preview?.formatted, locale],
  );
  const computation = useMemo(() => readComputation(preview?.computation), [preview?.computation]);
  const lines = useMemo(() => readDraftLines(preview?.draft.input), [preview?.draft.input]);

  function updateForm(patch: Partial<InvoiceFormState>): void {
    setForm((current) => ({ ...current, ...patch }));
    setSaved(null);
  }

  function changeClient(clientId: string): void {
    setForm((current) => ({ ...current, clientId }));
    setExchangeValues({});
    setSaved(null);
  }

  function exchangeEntry(currency: string): ExchangeRateInputState {
    return (
      exchangeValues[currency] ?? {
        rate: "",
        date: form.issueDate,
        source: "",
      }
    );
  }

  function updateExchange(currency: string, patch: Partial<ExchangeRateInputState>): void {
    setExchangeValues((current) => ({
      ...current,
      [currency]: {
        ...(current[currency] ?? { rate: "", date: form.issueDate, source: "" }),
        ...patch,
      },
    }));
    setSaved(null);
  }

  function handleSave(): void {
    if (!formReady || !exchangeReady) return;
    setSaved(null);
    save.mutate(previewInput, {
      onSuccess: (invoice) => {
        setSaved(invoice);
      },
    });
  }

  if (clientsQuery.isLoading) {
    return <FormSkeleton label={t("loading")} />;
  }

  const invalidRange =
    form.periodFrom !== "" && form.periodTo !== "" && form.periodFrom > form.periodTo;
  const canPreview = formReady && exchangeReady;
  const resultsReady =
    previewQuery.isSuccess && preview !== undefined && formatted !== null && computation !== null;

  return (
    <div className="space-y-8">
      {clientsQuery.data !== undefined && clients.length === 0 ? (
        <EmptyState title={t("noClients")} description={t("noClientsDescription")} />
      ) : (
        <>
          <section
            aria-labelledby="invoice-details-heading"
            className="space-y-4 rounded-lg border border-border bg-card p-4"
          >
            <h2 id="invoice-details-heading" className="text-base font-semibold">
              {t("filters.title")}
            </h2>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <FormField label={t("filters.client")} required>
                <select
                  className={SELECT_CLASS}
                  value={form.clientId}
                  onChange={(event) => {
                    changeClient(event.target.value);
                  }}
                >
                  <option value="">{t("filters.clientPlaceholder")}</option>
                  {clients.map((client) => (
                    <option key={client.id} value={client.id}>
                      {t("filters.clientOption", {
                        name: client.name,
                        currency: client.currency,
                      })}
                    </option>
                  ))}
                </select>
              </FormField>
              <FormField label={t("filters.issueDate")} required>
                <Input
                  type="date"
                  value={form.issueDate}
                  onChange={(event) => {
                    updateForm({ issueDate: event.target.value });
                  }}
                />
              </FormField>
              <FormField label={t("filters.periodFrom")} required>
                <Input
                  type="date"
                  value={form.periodFrom}
                  onChange={(event) => {
                    updateForm({ periodFrom: event.target.value });
                  }}
                />
              </FormField>
              <FormField label={t("filters.periodTo")} required>
                <Input
                  type="date"
                  value={form.periodTo}
                  onChange={(event) => {
                    updateForm({ periodTo: event.target.value });
                  }}
                />
              </FormField>
            </div>
            {invalidRange ? (
              <p role="alert" className="text-sm font-medium text-destructive">
                {t("filters.invalidRange")}
              </p>
            ) : null}
          </section>

          {selectedClient === undefined || foreignCurrencies.length === 0 ? null : (
            <section
              aria-labelledby="invoice-exchange-heading"
              className="space-y-4 rounded-lg border border-border bg-card p-4"
            >
              <header className="space-y-1">
                <h2 id="invoice-exchange-heading" className="text-base font-semibold">
                  {t("exchange.title")}
                </h2>
                <p className="text-sm text-muted-foreground">
                  {t("exchange.description", { currency: selectedClient.currency })}
                </p>
              </header>
              {foreignCurrencies.map((currency) => {
                const entry = exchangeEntry(currency);
                const invalid = !exchangeResult.ok && exchangeResult.invalid.has(currency);
                return (
                  <fieldset key={currency} className="grid gap-3 sm:grid-cols-3">
                    <legend className="mb-1 text-sm font-semibold">{currency}</legend>
                    <FormField
                      label={t("exchange.rateLabel", {
                        from: currency,
                        to: selectedClient.currency,
                      })}
                      {...(invalid && entry.rate.trim() !== ""
                        ? { error: t("exchange.rateInvalid") }
                        : {})}
                      required
                    >
                      <Input
                        inputMode="decimal"
                        value={entry.rate}
                        onChange={(event) => {
                          updateExchange(currency, { rate: event.target.value });
                        }}
                      />
                    </FormField>
                    <FormField label={t("exchange.date")} required>
                      <Input
                        type="date"
                        value={entry.date}
                        onChange={(event) => {
                          updateExchange(currency, { date: event.target.value });
                        }}
                      />
                    </FormField>
                    <FormField label={t("exchange.source")}>
                      <Input
                        value={entry.source}
                        maxLength={200}
                        placeholder={t("exchange.sourcePlaceholder")}
                        onChange={(event) => {
                          updateExchange(currency, { source: event.target.value });
                        }}
                      />
                    </FormField>
                  </fieldset>
                );
              })}
              {!exchangeReady ? (
                <p role="alert" className="text-sm font-medium text-destructive">
                  {t("exchange.required")}
                </p>
              ) : null}
            </section>
          )}

          {selectedClient === undefined ? (
            <p className="text-sm text-muted-foreground">{t("filters.chooseClient")}</p>
          ) : null}

          {!canPreview ? null : previewQuery.isLoading ? (
            <CardListSkeleton label={t("loadingPreview")} rows={3} />
          ) : resultsReady ? (
            <>
              <div className="flex flex-wrap items-center gap-3">
                <Button type="button" disabled={save.isPending} onClick={handleSave}>
                  {save.isPending ? t("actions.saving") : t("actions.save")}
                </Button>
                {save.isError ? (
                  <p role="alert" className="text-sm font-medium text-destructive">
                    {t("saveFailed")}
                  </p>
                ) : null}
              </div>

              <FatturaPaDownload
                client={selectedClient}
                profile={taxProfileQuery.data}
                saved={saved}
              />

              {saved === null ? null : (
                <section
                  role="status"
                  aria-labelledby="invoice-saved-heading"
                  className="space-y-1 rounded-lg border border-border bg-card p-4"
                >
                  <h2 id="invoice-saved-heading" className="text-base font-semibold">
                    {t("saved.title")}
                  </h2>
                  <p className="text-sm font-medium">
                    {t("saved.number", { number: saved.number ?? saved.id })}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {t("saved.status", { status: t(`status.${saved.status}`) })}
                  </p>
                  <p className="text-sm text-muted-foreground">{t("saved.snapshot")}</p>
                </section>
              )}

              <InvoiceResults
                formatted={formatted}
                computation={computation}
                lines={lines}
                currency={preview.currency}
                locale={locale}
              />
            </>
          ) : previewQuery.data === undefined ? null : (
            <p role="alert" className="text-sm font-medium text-destructive">
              {t("previewFailed")}
            </p>
          )}
        </>
      )}

      <TrpcErrorToasts
        errors={[
          clientsQuery.error,
          projectsQuery.error,
          tasksQuery.error,
          ratesQuery.error,
          previewQuery.error,
          save.error,
          taxProfileQuery.error,
        ]}
      />
    </div>
  );
}
