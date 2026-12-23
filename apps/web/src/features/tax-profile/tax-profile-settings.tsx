"use client";

import type { AppRouter } from "@fairhour/api";
import { Button, EmptyState } from "@fairhour/ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { isTRPCClientError } from "@trpc/client";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useMemo, useState, type SyntheticEvent } from "react";

import { TaxConfigForm } from "./config-form";
import { PackSelector } from "./pack-selector";
import {
  createDefaultConfig,
  prepareConfig,
  toConfigObject,
  toJsonSchema,
  validateConfig,
  type JsonObject,
} from "./schema";
import { FormSkeleton, PageSkeleton } from "@/components/loading-skeletons";
import { useTRPC } from "../../lib/trpc/client";
import { TrpcErrorToasts } from "../../lib/trpc/error-toast";

function isNotFound(error: unknown): boolean {
  return isTRPCClientError<AppRouter>(error) && error.data?.code === "NOT_FOUND";
}

/**
 * Workspace tax profile settings: pick an installed tax pack and edit its configuration with the
 * form generated from the pack's JSON Schema. Validation happens against the same schema and
 * shows errors inline before the profile is sent to the API.
 */
export function TaxProfileSettings() {
  const t = useTranslations("taxProfile");
  const locale = useLocale();
  const trpc = useTRPC();
  const queryClient = useQueryClient();

  const [selectedPackId, setSelectedPackId] = useState<string | null>(null);
  const [config, setConfig] = useState<JsonObject | null>(null);
  const [attempted, setAttempted] = useState(false);
  const [saved, setSaved] = useState(false);

  const packsQuery = useQuery(trpc.taxPacks.list.queryOptions({ locale }));
  const profileQuery = useQuery(trpc.taxProfiles.get.queryOptions({}));
  const profile = profileQuery.data;

  const effectivePackId = selectedPackId ?? profile?.packId ?? "";
  const describeQuery = useQuery(
    trpc.taxPacks.describe.queryOptions(
      { id: effectivePackId, locale },
      { enabled: effectivePackId !== "" },
    ),
  );
  const description = describeQuery.data;
  const schema = useMemo(
    () => (description === undefined ? undefined : toJsonSchema(description.configJsonSchema)),
    [description],
  );

  const update = useMutation(
    trpc.taxProfiles.update.mutationOptions({
      onSuccess: async (updated) => {
        setConfig(toConfigObject(updated.config));
        setSelectedPackId(updated.packId);
        setAttempted(false);
        setSaved(true);
        await queryClient.invalidateQueries({
          queryKey: trpc.taxProfiles.get.queryKey({}),
        });
      },
    }),
  );

  useEffect(() => {
    if (profile !== undefined && selectedPackId === null) {
      setSelectedPackId(profile.packId);
    }
  }, [profile, selectedPackId]);

  useEffect(() => {
    if (config !== null) return;
    if (profile === undefined || selectedPackId === null) return;
    if (description?.id !== selectedPackId) return;
    const packSchema = toJsonSchema(description.configJsonSchema);
    setConfig(
      selectedPackId === profile.packId
        ? toConfigObject(profile.config)
        : createDefaultConfig(packSchema),
    );
  }, [config, description, profile, selectedPackId]);

  const issues = useMemo(
    () =>
      attempted && schema !== undefined && config !== null ? validateConfig(schema, config) : [],
    [attempted, schema, config],
  );

  function selectPack(id: string): void {
    if (id === effectivePackId) return;
    setSelectedPackId(id);
    setConfig(null);
    setAttempted(false);
    setSaved(false);
    update.reset();
  }

  function changeConfig(next: JsonObject): void {
    setConfig(next);
    setSaved(false);
    update.reset();
  }

  function submit(event: SyntheticEvent<HTMLFormElement>): void {
    event.preventDefault();
    if (
      profile === undefined ||
      description === undefined ||
      schema === undefined ||
      config === null
    ) {
      return;
    }
    const currentIssues = validateConfig(schema, config);
    setAttempted(true);
    setSaved(false);
    if (currentIssues.length > 0) return;

    const countries = description.countries;
    const country =
      countries === "any" ? undefined : countries.length === 1 ? countries[0] : undefined;
    update.mutate({
      id: profile.id,
      packId: description.id,
      config: prepareConfig(schema, config),
      ...(country === undefined ? {} : { country }),
    });
  }

  if (packsQuery.isLoading || profileQuery.isLoading) {
    return <PageSkeleton label={t("loading")} action={false} rows={3} />;
  }

  const profileNotFound = isNotFound(profileQuery.error);
  if (profileNotFound) {
    return <EmptyState title={t("noProfileTitle")} description={t("noProfileDescription")} />;
  }

  const packs = packsQuery.data ?? [];
  const ready = config !== null && schema !== undefined && description?.id === effectivePackId;

  return (
    <div className="space-y-8">
      {packs.length === 0 ? (
        <EmptyState title={t("noPacks")} />
      ) : (
        <PackSelector
          packs={packs}
          selectedId={effectivePackId}
          onChange={selectPack}
          disabled={update.isPending}
        />
      )}

      {ready ? (
        <section className="space-y-4" aria-labelledby="tax-config-heading">
          <header className="space-y-1">
            <h2 id="tax-config-heading" className="text-lg font-semibold">
              {t("formTitle")}
            </h2>
          </header>
          <form onSubmit={submit} className="space-y-6">
            <TaxConfigForm
              schema={schema}
              value={config}
              issues={issues}
              onChange={changeConfig}
              disabled={update.isPending}
            />
            <div className="flex flex-wrap items-center gap-3">
              <Button type="submit" disabled={update.isPending}>
                {update.isPending ? t("saving") : t("save")}
              </Button>
              <p role="status" className="text-sm text-muted-foreground">
                {saved ? t("saved") : null}
              </p>
            </div>
            {attempted && issues.length > 0 ? (
              <p role="alert" className="text-sm font-medium text-destructive">
                {t("invalidForm")}
              </p>
            ) : null}
            {update.isError ? (
              <p role="alert" className="text-sm font-medium text-destructive">
                {t("saveFailed")}
              </p>
            ) : null}
          </form>
        </section>
      ) : (
        <FormSkeleton label={t("loadingForm")} />
      )}

      <TrpcErrorToasts
        errors={[packsQuery.error, profileQuery.error, describeQuery.error, update.error]}
      />
    </div>
  );
}
