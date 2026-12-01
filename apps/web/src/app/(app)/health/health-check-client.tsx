"use client";

import { Button, Card, CardContent, CardDescription, CardHeader } from "@fairhour/ui";
import { useQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";

import { useTRPC } from "@/lib/trpc/client";
import { TrpcErrorToasts } from "@/lib/trpc/error-toast";

/**
 * The browser half of the round trip. The health query goes through the typed React Query
 * client; the second query is disabled until the button asks for an error, so the toast mapping
 * can be seen without breaking the page.
 */
export function HealthCheckClient() {
  const t = useTranslations("health");
  const trpc = useTRPC();
  const health = useQuery(trpc.health.queryOptions());
  const failure = useQuery(
    trpc.taxPacks.describe.queryOptions({ id: "health-check-missing-pack" }, { enabled: false }),
  );

  const status = health.data ? t("statusOk") : t("statusLoading");

  return (
    <>
      <Card>
        <CardHeader>
          <h2 className="text-lg font-semibold leading-tight">{t("clientTitle")}</h2>
          <CardDescription>{t("clientDescription")}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <p data-testid="client-health" className="text-sm">
            {t("statusValue", { status })}
          </p>
          <Button
            variant="outline"
            onClick={() => {
              void failure.refetch();
            }}
          >
            {t("showError")}
          </Button>
        </CardContent>
      </Card>

      <TrpcErrorToasts errors={[health.error, failure.error]} />
    </>
  );
}
