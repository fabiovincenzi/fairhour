import { WEBHOOK_EVENTS } from "@fairhour/api";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { WebhookManager } from "./webhook-manager";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("webhooks");
  return { title: t("title") };
}

export default async function WebhooksPage() {
  const t = await getTranslations("webhooks");

  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("description")}</p>
      </header>
      <WebhookManager events={WEBHOOK_EVENTS} />
    </div>
  );
}
