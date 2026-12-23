import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { TaxProfileSettings } from "@/features/tax-profile";

export const dynamic = "force-dynamic";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("taxProfile");
  return { title: t("title") };
}

export default async function TaxSettingsPage() {
  const t = await getTranslations("taxProfile");

  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("description")}</p>
      </header>
      <TaxProfileSettings />
    </div>
  );
}
