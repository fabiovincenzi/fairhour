"use client";

import { Skeleton, Tabs, TabsContent, TabsList, TabsTrigger } from "@fairhour/ui";
import { useTranslations } from "next-intl";
import { type ReactNode, useId } from "react";

export interface ChartCardProps {
  readonly title: string;
  readonly description: string;
  readonly chart: ReactNode;
  readonly table: ReactNode;
  readonly loading?: boolean;
}

/**
 * One chart card with a chart/table switch. The table is a complete accessible alternative to
 * the visualisation, showing the same data with exact formatted values.
 */
export function ChartCard({ title, description, chart, table, loading = false }: ChartCardProps) {
  const t = useTranslations("reports.charts");
  const headingId = useId();

  return (
    <section
      aria-labelledby={headingId}
      className="space-y-3 rounded-lg border border-border bg-card p-4"
    >
      <header className="space-y-1">
        <h3 id={headingId} className="text-base font-semibold">
          {title}
        </h3>
        <p className="text-sm text-muted-foreground">{description}</p>
      </header>
      {loading ? (
        <div role="status">
          <Skeleton className="h-72 w-full" />
          <span className="sr-only">{t("loading")}</span>
        </div>
      ) : (
        <Tabs defaultValue="chart">
          <TabsList aria-label={title}>
            <TabsTrigger value="chart">{t("viewChart")}</TabsTrigger>
            <TabsTrigger value="table">{t("viewTable")}</TabsTrigger>
          </TabsList>
          <TabsContent value="chart">{chart}</TabsContent>
          <TabsContent value="table">{table}</TabsContent>
        </Tabs>
      )}
    </section>
  );
}
