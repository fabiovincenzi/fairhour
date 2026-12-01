import { Card, CardContent, CardDescription, CardHeader } from "@fairhour/ui";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { createServerCaller } from "@/lib/trpc/server";

import { HealthCheckClient } from "./health-check-client";

// Read the API on every request so the page always shows the current round trip.
export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("health");
  return { title: t("title") };
}

export default async function HealthPage() {
  const t = await getTranslations("health");
  const api = await createServerCaller();
  const health = await api.health();

  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("description")}</p>
      </header>

      <Card>
        <CardHeader>
          <h2 className="text-lg font-semibold leading-tight">{t("serverTitle")}</h2>
          <CardDescription>{t("serverDescription")}</CardDescription>
        </CardHeader>
        <CardContent>
          <p data-testid="server-health" data-status={health.status} className="text-sm">
            {t("statusValue", { status: t("statusOk") })}
          </p>
        </CardContent>
      </Card>

      <HealthCheckClient />
    </div>
  );
}
