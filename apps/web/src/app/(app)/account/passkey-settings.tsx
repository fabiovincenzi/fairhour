"use client";

import type { Passkey } from "@better-auth/passkey/client";
import { Button, EmptyState, FormField, Input } from "@fairhour/ui";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useState, type SyntheticEvent } from "react";

import { ListSkeleton } from "@/components/loading-skeletons";
import { authClient } from "@/lib/auth/client";

type Status = "idle" | "added" | "removed" | "error";

function formatDate(value: Date | string): string {
  const date = value instanceof Date ? value : new Date(value);
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(date);
}

/**
 * Register, list and remove WebAuthn passkeys for the signed-in user. Better Auth's passkey plugin
 * owns the credential ceremony, so this component only drives the browser API and renders the list.
 */
export function PasskeySettings() {
  const t = useTranslations("account");
  const [passkeys, setPasskeys] = useState<readonly Passkey[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadFailed, setLoadFailed] = useState(false);
  const [supported, setSupported] = useState(true);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<Status>("idle");

  const loadPasskeys = useCallback(async () => {
    setLoading(true);
    const result = await authClient.$fetch<Passkey[]>("/passkey/list-user-passkeys", {
      method: "GET",
    });
    setLoadFailed(result.error !== null);
    setPasskeys(result.data ?? []);
    setLoading(false);
  }, []);

  useEffect(() => {
    setSupported(typeof window.PublicKeyCredential !== "undefined");
    void loadPasskeys();
  }, [loadPasskeys]);

  async function handleAdd(event: SyntheticEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supported) return;
    setBusy(true);
    setStatus("idle");
    const trimmed = name.trim();
    const result = await authClient.passkey.addPasskey({
      ...(trimmed === "" ? {} : { name: trimmed }),
    });
    setBusy(false);
    if (result.error) {
      setStatus("error");
      return;
    }
    setName("");
    setStatus("added");
    await loadPasskeys();
  }

  async function handleDelete(id: string) {
    setBusy(true);
    setStatus("idle");
    const result = await authClient.passkey.deletePasskey({ id });
    setBusy(false);
    if (result.error) {
      setStatus("error");
      return;
    }
    setStatus("removed");
    await loadPasskeys();
  }

  return (
    <section className="max-w-md space-y-4" aria-labelledby="passkeys-heading">
      <header className="space-y-1">
        <h2 id="passkeys-heading" className="text-lg font-semibold">
          {t("passkeysTitle")}
        </h2>
        <p className="text-sm text-muted-foreground">{t("passkeysDescription")}</p>
      </header>

      {!supported ? (
        <p aria-live="polite" className="text-sm text-muted-foreground">
          {t("passkeysUnsupported")}
        </p>
      ) : null}

      {loadFailed ? (
        <p role="alert" className="text-sm text-destructive">
          {t("passkeysLoadFailed")}
        </p>
      ) : null}

      {loading ? (
        <ListSkeleton label={t("passkeysLoading")} rows={2} />
      ) : passkeys.length === 0 ? (
        <EmptyState title={t("noPasskeys")} description={t("noPasskeysDescription")} />
      ) : (
        <ul className="divide-y rounded-md border">
          {passkeys.map((passkey) => (
            <li key={passkey.id} className="flex items-center justify-between gap-3 px-3 py-2">
              <div className="min-w-0">
                <p className="truncate text-sm font-medium">
                  {passkey.name ?? t("unnamedPasskey")}
                </p>
                <p className="text-xs text-muted-foreground">
                  {t("passkeyCreated", { date: formatDate(passkey.createdAt) })}
                </p>
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={busy}
                onClick={() => void handleDelete(passkey.id)}
              >
                {t("removePasskey")}
              </Button>
            </li>
          ))}
        </ul>
      )}

      <form onSubmit={(event) => void handleAdd(event)} className="space-y-3">
        <FormField label={t("passkeyName")} description={t("passkeyNameHint")}>
          <Input
            name="passkeyName"
            value={name}
            maxLength={120}
            autoComplete="off"
            placeholder={t("passkeyNamePlaceholder")}
            onChange={(event) => {
              setName(event.target.value);
            }}
          />
        </FormField>
        <div className="flex items-center gap-3">
          <Button type="submit" disabled={busy || !supported}>
            {busy ? t("addingPasskey") : t("addPasskey")}
          </Button>
          <p aria-live="polite" className="text-sm text-muted-foreground">
            {status === "added" ? t("passkeyAdded") : null}
            {status === "removed" ? t("passkeyRemoved") : null}
            {status === "error" ? t("passkeyError") : null}
          </p>
        </div>
      </form>
    </section>
  );
}
