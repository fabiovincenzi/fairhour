import { Card, CardContent, CardDescription, CardHeader, EmptyState } from "@fairhour/ui";
import type { Metadata } from "next";
import { getFormatter, getTranslations } from "next-intl/server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("dashboard");
  return { title: t("title") };
}

export default async function DashboardPage() {
  const t = await getTranslations("dashboard");
  const format = await getFormatter();
  const date = format.dateTime(new Date(), { dateStyle: "full", timeStyle: "short" });
  const amount = format.number(1234.5, { style: "currency", currency: "EUR" });

  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("description")}</p>
      </header>

      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader>
            <h2 className="text-lg font-semibold leading-tight">{t("previewTitle")}</h2>
            <CardDescription>{t("previewDescription")}</CardDescription>
          </CardHeader>
          <CardContent>
            <p className="text-sm">{t("previewValue", { date, amount })}</p>
          </CardContent>
        </Card>

        <EmptyState title={t("placeholderTitle")} description={t("placeholderDescription")} />
      </div>
    </div>
  );
}
