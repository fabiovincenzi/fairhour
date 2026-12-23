"use client";

import { Badge, Button, EmptyState, FormField, Input } from "@fairhour/ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useLocale, useTimeZone, useTranslations } from "next-intl";
import { useState, type SyntheticEvent } from "react";

import { ListSkeleton } from "@/components/loading-skeletons";
import { useTRPC } from "@/lib/trpc/client";
import { TrpcErrorToasts } from "@/lib/trpc/error-toast";

const SCOPES = ["read", "write"] as const;
type Scope = (typeof SCOPES)[number];

const EMPTY_SCOPES: Record<Scope, boolean> = { read: true, write: false };

export function TokenManager() {
  const t = useTranslations("tokens");
  const locale = useLocale();
  const timeZone = useTimeZone();
  const trpc = useTRPC();
  const queryClient = useQueryClient();

  const [name, setName] = useState("");
  const [scopes, setScopes] = useState<Record<Scope, boolean>>(EMPTY_SCOPES);
  const [expiresOn, setExpiresOn] = useState("");
  const [createdToken, setCreatedToken] = useState<string | null>(null);
  const [copyStatus, setCopyStatus] = useState<"idle" | "copied" | "error">("idle");

  const list = useQuery(trpc.apiTokens.list.queryOptions({}));
  const create = useMutation(
    trpc.apiTokens.create.mutationOptions({
      onSuccess: async (created) => {
        setCreatedToken(created.token);
        setCopyStatus("idle");
        setName("");
        setScopes(EMPTY_SCOPES);
        setExpiresOn("");
        await queryClient.invalidateQueries({
          queryKey: trpc.apiTokens.list.queryKey({}),
        });
      },
    }),
  );
  const revoke = useMutation(
    trpc.apiTokens.revoke.mutationOptions({
      onSuccess: async () => {
        await queryClient.invalidateQueries({
          queryKey: trpc.apiTokens.list.queryKey({}),
        });
      },
    }),
  );

  const selectedScopes = SCOPES.filter((scope) => scopes[scope]);

  function formatDate(value: string): string {
    return new Intl.DateTimeFormat(locale, {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone,
    }).format(new Date(value));
  }

  function submit(event: SyntheticEvent<HTMLFormElement>): void {
    event.preventDefault();
    if (selectedScopes.length === 0 || name.trim() === "") return;
    create.mutate({
      name: name.trim(),
      scopes: selectedScopes,
      expiresAt: expiresOn === "" ? null : new Date(`${expiresOn}T23:59:59.999Z`).toISOString(),
    });
  }

  async function copyToken(): Promise<void> {
    if (createdToken === null) return;
    try {
      await navigator.clipboard.writeText(createdToken);
      setCopyStatus("copied");
    } catch {
      setCopyStatus("error");
    }
  }

  return (
    <div className="space-y-8">
      <section className="max-w-md space-y-4" aria-labelledby="create-token-heading">
        <header className="space-y-1">
          <h2 id="create-token-heading" className="text-lg font-semibold">
            {t("createTitle")}
          </h2>
          <p className="text-sm text-muted-foreground">{t("createDescription")}</p>
        </header>

        {createdToken !== null ? (
          <div className="space-y-2 rounded-md border border-border bg-muted p-4">
            <h3 className="text-sm font-semibold">{t("createdTitle")}</h3>
            <p className="text-sm text-muted-foreground">{t("createdDescription")}</p>
            <FormField label={t("tokenValue")}>
              <Input
                value={createdToken}
                readOnly
                onFocus={(event) => {
                  event.target.select();
                }}
              />
            </FormField>
            <div className="flex items-center gap-3">
              <Button type="button" variant="outline" onClick={() => void copyToken()}>
                {t("copy")}
              </Button>
              <p aria-live="polite" className="text-sm text-muted-foreground">
                {copyStatus === "copied" ? t("copied") : null}
                {copyStatus === "error" ? t("copyFailed") : null}
              </p>
            </div>
          </div>
        ) : null}

        <form onSubmit={submit} className="space-y-4">
          <FormField label={t("name")} description={t("nameHint")} required>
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

          <fieldset className="space-y-2">
            <legend className="text-sm font-medium text-foreground">{t("scopes")}</legend>
            {SCOPES.map((scope) => (
              <label key={scope} className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={scopes[scope]}
                  onChange={(event) => {
                    setScopes((current) => ({ ...current, [scope]: event.target.checked }));
                  }}
                />
                <span>{t(`scope.${scope}`)}</span>
              </label>
            ))}
            <p className="text-sm text-muted-foreground">{t("scopesHint")}</p>
          </fieldset>

          <FormField label={t("expiry")} description={t("expiryHint")}>
            <Input
              type="date"
              name="expiresOn"
              value={expiresOn}
              onChange={(event) => {
                setExpiresOn(event.target.value);
              }}
            />
          </FormField>

          <div className="flex items-center gap-3">
            <Button
              type="submit"
              disabled={create.isPending || selectedScopes.length === 0 || name.trim() === ""}
            >
              {create.isPending ? t("creating") : t("create")}
            </Button>
            {selectedScopes.length === 0 ? (
              <p className="text-sm text-destructive">{t("scopesRequired")}</p>
            ) : null}
          </div>
        </form>
      </section>

      <section className="space-y-3" aria-labelledby="token-list-heading">
        <header className="space-y-1">
          <h2 id="token-list-heading" className="text-lg font-semibold">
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
            {list.data.items.map((token) => (
              <li key={token.id} className="flex flex-wrap items-start justify-between gap-3 p-3">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="truncate text-sm font-medium">{token.name}</p>
                    <code className="rounded bg-muted px-1.5 py-0.5 text-xs">
                      {token.tokenPrefix}…
                    </code>
                    {token.revokedAt === null ? null : (
                      <Badge variant="danger">{t("revoked")}</Badge>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {token.scopes.map((scope) => (
                      <Badge key={scope} variant="secondary">
                        {t(`scope.${scope}`)}
                      </Badge>
                    ))}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {token.expiresAt === null
                      ? t("noExpiry")
                      : t("expiresOn", { date: formatDate(token.expiresAt) })}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {token.lastUsedAt === null
                      ? t("neverUsed")
                      : t("lastUsed", { date: formatDate(token.lastUsedAt) })}
                  </p>
                </div>
                {token.revokedAt === null ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={revoke.isPending}
                    onClick={() => {
                      revoke.mutate({ id: token.id });
                    }}
                  >
                    {revoke.isPending ? t("revoking") : t("revoke")}
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>

      <TrpcErrorToasts errors={[list.error, create.error, revoke.error]} />
    </div>
  );
}
