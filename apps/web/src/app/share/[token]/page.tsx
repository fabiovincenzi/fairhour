import type { AppRouter } from "@fairhour/api";
import { EmptyState } from "@fairhour/ui";
import type { inferRouterOutputs } from "@trpc/server";
import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";

import { ReportSummary } from "@/features/reports/report-summary";
import { ReportTable } from "@/features/reports/report-table";
import { summarizeReport } from "@/features/reports/totals";
import { createServerCaller } from "@/lib/trpc/server";

// A share link can be revoked at any moment: never cache or prerender the public view.
export const dynamic = "force-dynamic";

type SharedReport = inferRouterOutputs<AppRouter>["shareLinks"]["resolve"];

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("share");
  return {
    title: t("title"),
    description: t("description"),
    robots: { index: false, follow: false },
  };
}

export default async function SharePage({
  params,
}: {
  readonly params: Promise<{ readonly token: string }>;
}) {
  const { token } = await params;
  const t = await getTranslations("share");
  const locale = await getLocale();
  const api = await createServerCaller();

  const report: SharedReport | null = await api.shareLinks.resolve({ token }).catch(() => null);

  if (report === null) {
    return (
      <main id="main-content" className="mx-auto w-full max-w-4xl px-4 py-8">
        <EmptyState title={t("invalidTitle")} description={t("invalidDescription")} />
      </main>
    );
  }

  const totals = summarizeReport(report.groups);

  return (
    <main id="main-content" className="mx-auto w-full max-w-5xl space-y-6 px-4 py-8">
      <header className="space-y-1">
        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
          {t("readOnly")}
        </p>
        <h1 className="text-2xl font-semibold tracking-tight">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("description")}</p>
      </header>

      {report.groups.length === 0 ? (
        <EmptyState title={t("empty")} description={t("emptyDescription")} />
      ) : (
        <>
          <ReportSummary totals={totals} locale={locale} />
          <ReportTable groups={report.groups} groupBy={report.groupBy} locale={locale} />
        </>
      )}
    </main>
  );
}
