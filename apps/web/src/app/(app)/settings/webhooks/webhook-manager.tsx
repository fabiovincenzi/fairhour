"use client";

import { Badge, Button, EmptyState, FormField, Input } from "@fairhour/ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocale, useTimeZone, useTranslations } from "next-intl";
import { useState, type SyntheticEvent } from "react";

import { ListSkeleton } from "@/components/loading-skeletons";
import { useTRPC } from "@/lib/trpc/client";
import { TrpcErrorToasts } from "@/lib/trpc/error-toast";

interface WebhookRow {
  readonly id: string;
  readonly name: string | null;
  readonly url: string;
  readonly events: readonly string[];
  readonly active: boolean;
  readonly archivedAt: string | null;
}

type EventSelection = Record<string, boolean>;

function selectionFor(events: readonly string[]): EventSelection {
  return Object.fromEntries(events.map((event) => [event, true]));
}

function statusVariant(
  status: "pending" | "delivering" | "succeeded" | "failed",
): "warning" | "info" | "success" | "danger" {
  switch (status) {
    case "pending":
      return "warning";
    case "delivering":
      return "info";
    case "succeeded":
      return "success";
    case "failed":
      return "danger";
  }
}

function Deliveries({ id }: { readonly id: string }) {
  const t = useTranslations("webhooks");
  const locale = useLocale();
  const timeZone = useTimeZone();
  const trpc = useTRPC();
  const list = useQuery(trpc.webhooks.deliveries.queryOptions({ id, limit: 20 }));

  function formatDate(value: string): string {
    return new Intl.DateTimeFormat(locale, {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone,
    }).format(new Date(value));
  }

  if (list.isLoading) {
    return <ListSkeleton label={t("deliveriesLoading")} rows={2} />;
  }

  return (
    <div className="space-y-2">
      {list.data === undefined || list.data.items.length === 0 ? (
        <EmptyState
          title={t("deliveriesEmpty")}
          description={t("deliveriesEmptyDescription")}
          className="p-4"
        />
      ) : (
        <ul className="divide-y rounded-md border">
          {list.data.items.map((delivery) => (
            <li key={delivery.id} className="space-y-1 p-3">
              <div className="flex flex-wrap items-center gap-2">
                <code className="text-xs">{delivery.event}</code>
                <Badge variant={statusVariant(delivery.status)}>
                  {t(`status.${delivery.status}`)}
                </Badge>
                {delivery.responseStatus === null ? null : (
                  <span className="text-xs text-muted-foreground">
                    {t("responseStatus", { status: delivery.responseStatus })}
                  </span>
                )}
              </div>
              <p className="text-xs text-muted-foreground">
                {t("attempts", { count: delivery.attempts })}
              </p>
              {delivery.lastAttemptAt === null ? null : (
                <p className="text-xs text-muted-foreground">
                  {t("lastAttempt", { date: formatDate(delivery.lastAttemptAt) })}
                </p>
              )}
              {delivery.nextAttemptAt === null ? null : (
                <p className="text-xs text-muted-foreground">
                  {t("nextAttempt", { date: formatDate(delivery.nextAttemptAt) })}
                </p>
              )}
              {delivery.lastError === null ? null : (
                <p className="text-xs text-destructive">
                  {t("deliveryError", { message: delivery.lastError })}
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
      <TrpcErrorToasts errors={[list.error]} />
    </div>
  );
}

export function WebhookManager({ events }: { readonly events: readonly string[] }) {
  const t = useTranslations("webhooks");
  const trpc = useTRPC();
  const queryClient = useQueryClient();

  const [name, setName] = useState("");
  const [url, setUrl] = useState("");
  const [selected, setSelected] = useState<EventSelection>(() => selectionFor(events.slice(0, 1)));
  const [active, setActive] = useState(true);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [revealed, setRevealed] = useState<{ readonly id: string; readonly secret: string } | null>(
    null,
  );
  const [copyStatus, setCopyStatus] = useState<"idle" | "copied" | "error">("idle");
  const [expanded, setExpanded] = useState<string | null>(null);

  const list = useQuery(trpc.webhooks.list.queryOptions({}));

  function resetForm(): void {
    setEditingId(null);
    setName("");
    setUrl("");
    setSelected(selectionFor(events.slice(0, 1)));
    setActive(true);
  }

  function invalidateList(): Promise<void> {
    return queryClient.invalidateQueries({ queryKey: trpc.webhooks.list.queryKey({}) });
  }

  const create = useMutation(
    trpc.webhooks.create.mutationOptions({
      onSuccess: async (created) => {
        setRevealed({ id: created.webhook.id, secret: created.secret });
        setCopyStatus("idle");
        resetForm();
        await invalidateList();
      },
    }),
  );

  const update = useMutation(
    trpc.webhooks.update.mutationOptions({
      onSuccess: async () => {
        resetForm();
        await invalidateList();
      },
    }),
  );

  const archive = useMutation(
    trpc.webhooks.archive.mutationOptions({
      onSuccess: async (archived) => {
        if (editingId === archived.id) resetForm();
        if (expanded === archived.id) setExpanded(null);
        await invalidateList();
      },
    }),
  );

  const rotate = useMutation(
    trpc.webhooks.rotateSecret.mutationOptions({
      onSuccess: async (rotated) => {
        setRevealed({ id: rotated.webhook.id, secret: rotated.secret });
        setCopyStatus("idle");
        await invalidateList();
      },
    }),
  );

  const eventOptions = [...new Set([...events, ...Object.keys(selected)])];
  const chosenEvents = eventOptions.filter((event) => selected[event] === true);
  const busy = create.isPending || update.isPending;

  function startEdit(webhook: WebhookRow): void {
    setEditingId(webhook.id);
    setName(webhook.name ?? "");
    setUrl(webhook.url);
    setSelected(selectionFor(webhook.events));
    setActive(webhook.active);
    setRevealed(null);
  }

  function submit(event: SyntheticEvent<HTMLFormElement>): void {
    event.preventDefault();
    if (url.trim() === "" || chosenEvents.length === 0) return;
    const fields = {
      name: name.trim() === "" ? null : name.trim(),
      url: url.trim(),
      events: chosenEvents,
      active,
    };
    if (editingId === null) {
      create.mutate(fields);
    } else {
      update.mutate({ id: editingId, ...fields });
    }
  }

  async function copySecret(): Promise<void> {
    if (revealed === null) return;
    try {
      await navigator.clipboard.writeText(revealed.secret);
      setCopyStatus("copied");
    } catch {
      setCopyStatus("error");
    }
  }

  return (
    <div className="space-y-8">
      <section className="max-w-xl space-y-4" aria-labelledby="webhook-form-heading">
        <header className="space-y-1">
          <h2 id="webhook-form-heading" className="text-lg font-semibold">
            {editingId === null ? t("createTitle") : t("editTitle")}
          </h2>
          <p className="text-sm text-muted-foreground">
            {editingId === null ? t("createDescription") : t("editDescription")}
          </p>
        </header>

        {revealed === null ? null : (
          <div className="space-y-2 rounded-md border border-border bg-muted p-4">
            <h3 className="text-sm font-semibold">{t("secretTitle")}</h3>
            <p className="text-sm text-muted-foreground">{t("secretDescription")}</p>
            <FormField label={t("secretValue")}>
              <Input
                value={revealed.secret}
                readOnly
                onFocus={(event) => {
                  event.target.select();
                }}
              />
            </FormField>
            <p className="text-xs text-muted-foreground">{t("signatureHint")}</p>
            <div className="flex items-center gap-3">
              <Button type="button" variant="outline" onClick={() => void copySecret()}>
                {t("copy")}
              </Button>
              <p aria-live="polite" className="text-sm text-muted-foreground">
                {copyStatus === "copied" ? t("copied") : null}
                {copyStatus === "error" ? t("copyFailed") : null}
              </p>
            </div>
          </div>
        )}

        <form onSubmit={submit} className="space-y-4">
          <FormField label={t("name")} description={t("nameHint")}>
            <Input
              name="name"
              value={name}
              maxLength={120}
              autoComplete="off"
              placeholder={t("namePlaceholder")}
              onChange={(event) => {
                setName(event.target.value);
              }}
            />
          </FormField>

          <FormField label={t("url")} description={t("urlHint")} required>
            <Input
              name="url"
              type="url"
              value={url}
              required
              maxLength={2048}
              autoComplete="url"
              placeholder={t("urlPlaceholder")}
              onChange={(event) => {
                setUrl(event.target.value);
              }}
            />
          </FormField>

          <fieldset className="space-y-2">
            <legend className="text-sm font-medium text-foreground">{t("events")}</legend>
            {eventOptions.map((event) => (
              <label key={event} className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={selected[event] === true}
                  onChange={(input) => {
                    setSelected((current) => ({
                      ...current,
                      [event]: input.target.checked,
                    }));
                  }}
                />
                <code>{event}</code>
              </label>
            ))}
            <p className="text-sm text-muted-foreground">{t("eventsHint")}</p>
            {chosenEvents.length === 0 ? (
              <p className="text-sm text-destructive">{t("eventsRequired")}</p>
            ) : null}
          </fieldset>

          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={active}
              onChange={(input) => {
                setActive(input.target.checked);
              }}
            />
            <span>{t("active")}</span>
          </label>
          <p className="text-sm text-muted-foreground">{t("activeHint")}</p>

          <div className="flex items-center gap-3">
            <Button type="submit" disabled={busy || url.trim() === "" || chosenEvents.length === 0}>
              {busy
                ? editingId === null
                  ? t("creating")
                  : t("saving")
                : editingId === null
                  ? t("create")
                  : t("save")}
            </Button>
            {editingId === null ? null : (
              <Button type="button" variant="outline" onClick={resetForm}>
                {t("cancel")}
              </Button>
            )}
          </div>
        </form>
      </section>

      <section className="space-y-3" aria-labelledby="webhook-list-heading">
        <header className="space-y-1">
          <h2 id="webhook-list-heading" className="text-lg font-semibold">
            {t("listTitle")}
          </h2>
          <p className="text-sm text-muted-foreground">{t("listDescription")}</p>
        </header>

        {list.isLoading ? (
          <ListSkeleton label={t("loading")} rows={3} />
        ) : list.data === undefined || list.data.items.length === 0 ? (
          <EmptyState title={t("empty")} description={t("emptyDescription")} />
        ) : (
          <ul className="divide-y rounded-md border">
            {list.data.items.map((webhook) => (
              <li key={webhook.id} className="space-y-3 p-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="truncate text-sm font-medium">{webhook.name ?? webhook.url}</p>
                      {webhook.active ? null : <Badge variant="warning">{t("inactive")}</Badge>}
                      {webhook.archivedAt === null ? null : (
                        <Badge variant="secondary">{t("archived")}</Badge>
                      )}
                    </div>
                    <code className="block break-all text-xs text-muted-foreground">
                      {webhook.url}
                    </code>
                    <div className="flex flex-wrap gap-1">
                      {webhook.events.map((event) => (
                        <Badge key={event} variant="secondary">
                          {event}
                        </Badge>
                      ))}
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        startEdit(webhook);
                      }}
                    >
                      {t("edit")}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={rotate.isPending}
                      onClick={() => {
                        rotate.mutate({ id: webhook.id });
                      }}
                    >
                      {rotate.isPending ? t("rotating") : t("rotate")}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={archive.isPending}
                      onClick={() => {
                        archive.mutate({ id: webhook.id });
                      }}
                    >
                      {archive.isPending ? t("archiving") : t("archive")}
                    </Button>
                  </div>
                </div>

                {revealed !== null && revealed.id === webhook.id ? (
                  <div className="space-y-1 rounded-md border border-border bg-muted p-3">
                    <FormField label={t("secretValue")} description={t("secretDescription")}>
                      <Input value={revealed.secret} readOnly />
                    </FormField>
                  </div>
                ) : null}

                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setExpanded((current) => (current === webhook.id ? null : webhook.id));
                    }}
                  >
                    {expanded === webhook.id ? t("hideDeliveries") : t("showDeliveries")}
                  </Button>
                </div>
                {expanded === webhook.id ? <Deliveries id={webhook.id} /> : null}
              </li>
            ))}
          </ul>
        )}
      </section>

      <TrpcErrorToasts
        errors={[list.error, create.error, update.error, archive.error, rotate.error]}
      />
    </div>
  );
}
