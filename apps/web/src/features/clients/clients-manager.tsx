"use client";

import type { AppRouter } from "@fairhour/api";
import { assertCurrencyCode } from "@fairhour/money";
import {
  Badge,
  Button,
  EmptyState,
  FormField,
  Input,
  Toast,
  ToastAction,
  ToastClose,
  ToastDescription,
  ToastProvider,
  ToastTitle,
  ToastViewport,
} from "@fairhour/ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { isTRPCClientError } from "@trpc/client";
import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";

import { ClientForm } from "./client-form";
import {
  clientToCreatePayload,
  clientToFormValues,
  emptyClientFormValues,
  rateForClient,
  rateUnitForBillingMode,
  type BillingMode,
  type ClientDto,
  type ClientFormPayload,
  type ClientRateRow,
  type RateUnit,
} from "./client-form-model";
import { formatMoneyAmount, trimDecimal } from "./format";
import { ListSkeleton } from "@/components/loading-skeletons";
import { useTRPC } from "@/lib/trpc/client";
import { TrpcErrorToasts } from "@/lib/trpc/error-toast";

interface RemovedRate {
  readonly unit: RateUnit;
  readonly amount: string;
  readonly currency: string;
}

type UndoState =
  | { readonly kind: "archive"; readonly client: ClientDto }
  | {
      readonly kind: "delete";
      readonly client: ClientDto;
      readonly rates: readonly RemovedRate[];
    };

export function ClientsManager() {
  const t = useTranslations("clients");
  const errorsT = useTranslations("errors");
  const locale = useLocale();
  const trpc = useTRPC();
  const queryClient = useQueryClient();

  const [creating, setCreating] = useState(false);
  const [editingClient, setEditingClient] = useState<ClientDto | null>(null);
  const [showArchived, setShowArchived] = useState(false);
  const [query, setQuery] = useState("");
  const [actionError, setActionError] = useState<unknown>(null);
  const [notice, setNotice] = useState<"deleteReferenced" | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [undo, setUndo] = useState<UndoState | null>(null);
  const [undoBusy, setUndoBusy] = useState(false);

  const trimmedQuery = query.trim();
  const list = useQuery(
    trpc.clients.list.queryOptions({
      limit: 200,
      includeArchived: showArchived,
      ...(trimmedQuery === "" ? {} : { query: trimmedQuery }),
    }),
  );
  const rates = useQuery(trpc.rates.list.queryOptions({ scope: "client", limit: 200 }));

  const create = useMutation(trpc.clients.create.mutationOptions());
  const update = useMutation(trpc.clients.update.mutationOptions());
  const archive = useMutation(trpc.clients.archive.mutationOptions());
  const restore = useMutation(trpc.clients.restore.mutationOptions());
  const remove = useMutation(trpc.clients.delete.mutationOptions());
  const setRate = useMutation(trpc.rates.set.mutationOptions());
  const deleteRate = useMutation(trpc.rates.delete.mutationOptions());

  async function refresh(): Promise<void> {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: trpc.clients.pathKey() }),
      queryClient.invalidateQueries({ queryKey: trpc.rates.pathKey() }),
    ]);
  }

  function clearMessages(): void {
    setActionError(null);
    setNotice(null);
  }

  function openCreate(): void {
    clearMessages();
    setEditingClient(null);
    setCreating(true);
  }

  function openEdit(client: ClientDto): void {
    clearMessages();
    setCreating(false);
    setEditingClient(client);
  }

  function closeForm(): void {
    setCreating(false);
    setEditingClient(null);
  }

  async function syncRate(
    clientId: string,
    billingMode: BillingMode,
    currency: string,
    defaultRate: string | null,
  ): Promise<void> {
    const unit = rateUnitForBillingMode(billingMode);
    const clientRates = (rates.data ?? []).filter((rate) => rate.clientId === clientId);

    if (unit === null || defaultRate === null) {
      for (const rate of clientRates) {
        await deleteRate.mutateAsync({ id: rate.id });
      }
      return;
    }

    for (const rate of clientRates) {
      if (rate.unit !== unit) {
        await deleteRate.mutateAsync({ id: rate.id });
      }
    }
    await setRate.mutateAsync({
      scope: "client",
      clientId,
      unit,
      amount: defaultRate,
      currency: assertCurrencyCode(currency),
    });
  }

  async function handleSubmit(
    payload: ClientFormPayload,
    defaultRate: string | null,
  ): Promise<void> {
    clearMessages();
    try {
      if (editingClient === null) {
        const created = await create.mutateAsync(payload);
        await syncRate(created.id, payload.billingMode, payload.currency, defaultRate);
      } else {
        await update.mutateAsync({ id: editingClient.id, ...payload });
        await syncRate(editingClient.id, payload.billingMode, payload.currency, defaultRate);
      }
      closeForm();
      await refresh();
    } catch (error) {
      setActionError(error);
      await refresh();
    }
  }

  async function handleArchive(client: ClientDto): Promise<void> {
    clearMessages();
    try {
      const archived = await archive.mutateAsync({ id: client.id });
      if (editingClient?.id === client.id) closeForm();
      setUndo({ kind: "archive", client: archived });
      await refresh();
    } catch (error) {
      setActionError(error);
    }
  }

  async function handleRestore(client: ClientDto): Promise<void> {
    clearMessages();
    try {
      await restore.mutateAsync({ id: client.id });
      if (undo?.kind === "archive" && undo.client.id === client.id) setUndo(null);
      await refresh();
    } catch (error) {
      setActionError(error);
    }
  }

  async function handleDelete(client: ClientDto): Promise<void> {
    clearMessages();
    setDeletingId(client.id);
    const clientRates = (rates.data ?? []).filter((rate) => rate.clientId === client.id);
    const removed: RemovedRate[] = [];
    try {
      for (const rate of clientRates) {
        await deleteRate.mutateAsync({ id: rate.id });
        removed.push({ unit: rate.unit, amount: rate.amount, currency: rate.currency });
      }
      try {
        await remove.mutateAsync({ id: client.id });
      } catch (error) {
        await Promise.all(
          removed.map(async (rate) => {
            await setRate
              .mutateAsync({
                scope: "client",
                clientId: client.id,
                unit: rate.unit,
                amount: rate.amount,
                currency: assertCurrencyCode(rate.currency),
              })
              .catch(() => undefined);
          }),
        );
        throw error;
      }
      if (editingClient?.id === client.id) closeForm();
      setUndo({ kind: "delete", client, rates: removed });
      await refresh();
    } catch (error) {
      if (isTRPCClientError<AppRouter>(error) && error.data?.code === "CONFLICT") {
        setNotice("deleteReferenced");
      } else {
        setActionError(error);
      }
      await refresh();
    } finally {
      setDeletingId(null);
    }
  }

  async function handleUndo(): Promise<void> {
    if (undo === null) return;
    clearMessages();
    setUndoBusy(true);
    try {
      if (undo.kind === "archive") {
        await restore.mutateAsync({ id: undo.client.id });
      } else {
        const recreated = await create.mutateAsync(clientToCreatePayload(undo.client));
        for (const rate of undo.rates) {
          await setRate.mutateAsync({
            scope: "client",
            clientId: recreated.id,
            unit: rate.unit,
            amount: rate.amount,
            currency: assertCurrencyCode(rate.currency),
          });
        }
        if (undo.client.archivedAt !== null) {
          await archive.mutateAsync({ id: recreated.id });
        }
      }
      setUndo(null);
      await refresh();
    } catch (error) {
      setUndo(null);
      setActionError(error);
      await refresh();
    } finally {
      setUndoBusy(false);
    }
  }

  function rateText(client: ClientDto, rate: ClientRateRow | undefined): string {
    if (client.billingMode === "fixed") {
      return client.fixedAmount === null
        ? t("noRate")
        : t("fixedRate", {
            rate: formatMoneyAmount(client.fixedAmount.amount, client.fixedAmount.currency, locale),
          });
    }
    if (rate === undefined) return t("noRate");
    const key = rate.unit === "hour" ? "rateHourly" : "rateDaily";
    return t(key, { rate: formatMoneyAmount(rate.amount, rate.currency, locale) });
  }

  const formOpen = creating || editingClient !== null;
  const editingRate =
    editingClient === null
      ? undefined
      : rateForClient(rates.data ?? [], editingClient.id, editingClient.billingMode);
  const initialValues =
    editingClient === null
      ? emptyClientFormValues()
      : clientToFormValues(
          editingClient,
          editingRate === undefined ? null : trimDecimal(editingRate.amount),
        );
  const formBusy =
    create.isPending || update.isPending || setRate.isPending || deleteRate.isPending;
  const isLoading = list.isLoading || rates.isLoading;

  return (
    <div className="space-y-8">
      {notice === null ? null : (
        <p role="alert" className="text-sm font-medium text-destructive">
          {t(notice)}
        </p>
      )}

      {formOpen ? (
        <ClientForm
          key={editingClient?.id ?? "new"}
          mode={editingClient === null ? "create" : "edit"}
          initialValues={initialValues}
          pending={formBusy}
          onSubmit={(payload, defaultRate) => {
            void handleSubmit(payload, defaultRate);
          }}
          onCancel={closeForm}
        />
      ) : null}

      <section className="space-y-4" aria-labelledby="clients-list-heading">
        <header className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <h2 id="clients-list-heading" className="text-lg font-semibold">
              {t("listTitle")}
            </h2>
            <p className="text-sm text-muted-foreground">{t("listDescription")}</p>
          </div>
          <Button type="button" onClick={openCreate}>
            {t("new")}
          </Button>
        </header>

        <div className="flex flex-wrap items-end gap-4">
          <FormField label={t("searchLabel")} className="w-full sm:w-72">
            <Input
              type="search"
              name="query"
              value={query}
              placeholder={t("searchPlaceholder")}
              onChange={(event) => {
                setQuery(event.target.value);
              }}
            />
          </FormField>
          <label className="flex items-center gap-2 pb-2 text-sm">
            <input
              type="checkbox"
              checked={showArchived}
              onChange={(event) => {
                setShowArchived(event.target.checked);
              }}
            />
            <span>{t("showArchived")}</span>
          </label>
        </div>

        {isLoading ? (
          <ListSkeleton label={t("loading")} rows={4} />
        ) : list.data === undefined ? null : list.data.items.length === 0 ? (
          <EmptyState
            title={t("empty")}
            description={t("emptyDescription")}
            action={
              <Button type="button" onClick={openCreate}>
                {t("new")}
              </Button>
            }
          />
        ) : (
          <ul className="divide-y rounded-md border">
            {list.data.items.map((client) => {
              const rate = rateForClient(rates.data ?? [], client.id, client.billingMode);
              return (
                <li
                  key={client.id}
                  className="flex flex-wrap items-start justify-between gap-3 p-3"
                >
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="truncate text-sm font-medium">{client.name}</p>
                      <Badge variant="secondary">{t(`kindOptions.${client.kind}`)}</Badge>
                      {client.archivedAt === null ? null : (
                        <Badge variant="warning">{t("archived")}</Badge>
                      )}
                    </div>
                    {client.legalName === null || client.legalName === "" ? null : (
                      <p className="text-xs text-muted-foreground">{client.legalName}</p>
                    )}
                    <p className="text-xs text-muted-foreground">
                      {client.currency} · {t(`billingModeOptions.${client.billingMode}`)}
                    </p>
                    <p className="text-xs text-muted-foreground">{rateText(client, rate)}</p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {client.archivedAt === null ? (
                      <>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            openEdit(client);
                          }}
                        >
                          {t("edit")}
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={archive.isPending}
                          onClick={() => {
                            void handleArchive(client);
                          }}
                        >
                          {archive.isPending ? t("archiving") : t("archive")}
                        </Button>
                      </>
                    ) : (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={restore.isPending}
                        onClick={() => {
                          void handleRestore(client);
                        }}
                      >
                        {restore.isPending ? t("restoring") : t("restore")}
                      </Button>
                    )}
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={deletingId === client.id}
                      onClick={() => {
                        void handleDelete(client);
                      }}
                    >
                      {deletingId === client.id ? t("deleting") : t("delete")}
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {undo === null ? null : (
        <ToastProvider swipeDirection="right" duration={10000}>
          <Toast
            open
            duration={10000}
            onOpenChange={(open) => {
              if (!open && !undoBusy) setUndo(null);
            }}
          >
            <div className="grid gap-1">
              <ToastTitle>
                {undo.kind === "archive" ? t("archiveNotice") : t("deleteNotice")}
              </ToastTitle>
              <ToastDescription>{undo.client.name}</ToastDescription>
            </div>
            <ToastAction
              altText={t("undo")}
              disabled={undoBusy}
              onClick={() => {
                void handleUndo();
              }}
            >
              {undoBusy ? t("undoing") : t("undo")}
            </ToastAction>
            <ToastClose label={errorsT("close")} />
          </Toast>
          <ToastViewport />
        </ToastProvider>
      )}

      <TrpcErrorToasts errors={[actionError, list.error, rates.error]} />
    </div>
  );
}
