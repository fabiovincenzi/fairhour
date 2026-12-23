"use client";

import {
  DurationText,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@fairhour/ui";
import { useTranslations } from "next-intl";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import { formatAmountDto, formatGroupLabel } from "../totals";
import type { ReportGroupDto } from "../types";
import { ChartCard } from "./chart-card";
import { CHART_HEIGHT, formatChartNumber, moneyDtoToChartNumber } from "./chart-data";
import { seriesColor } from "./palette";
import { useChartPalette } from "./use-chart-palette";

export interface RevenueByClientChartProps {
  readonly groups: readonly ReportGroupDto[];
  readonly locale: string;
  readonly loading?: boolean;
}

/** Billable revenue per client, drawn per currency without converting amounts. */
export function RevenueByClientChart({
  groups,
  locale,
  loading = false,
}: RevenueByClientChartProps) {
  const t = useTranslations("reports.charts");
  const tReports = useTranslations("reports");
  const palette = useChartPalette();
  const unassignedLabel = tReports("groupNames.unassigned");
  const rows = groups.map((group) => ({
    group,
    label: formatGroupLabel(group, "client", locale, unassignedLabel),
  }));
  const currencies = [
    ...new Set(groups.flatMap((group) => group.amounts.map((amount) => amount.currency))),
  ].sort();

  const chartData = rows.map((row) => {
    const entry: Record<string, string | number> = { label: row.label };
    for (const currency of currencies) entry[`amount_${currency}`] = 0;
    for (const amount of row.group.amounts) {
      entry[`amount_${amount.currency}`] = moneyDtoToChartNumber(amount);
    }
    return entry;
  });

  const chart =
    currencies.length === 0 ? (
      <p className="text-sm text-muted-foreground">{t("revenueByClient.empty")}</p>
    ) : (
      <div
        role="img"
        aria-label={t("revenueByClient.ariaLabel")}
        className="w-full"
        style={{ height: CHART_HEIGHT }}
      >
        <ResponsiveContainer
          width="100%"
          height="100%"
          initialDimension={{ width: 640, height: CHART_HEIGHT }}
        >
          <BarChart data={chartData} margin={{ top: 8, right: 16, bottom: 8, left: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke={palette.grid} vertical={false} />
            <XAxis
              dataKey="label"
              stroke={palette.axis}
              tick={{ fill: palette.axis, fontSize: 12 }}
              tickLine={false}
            />
            <YAxis
              stroke={palette.axis}
              tick={{ fill: palette.axis, fontSize: 12 }}
              tickLine={false}
              axisLine={false}
              width={56}
            />
            <Tooltip
              cursor={{ fill: palette.grid, fillOpacity: 0.4 }}
              contentStyle={{
                backgroundColor: palette.tooltipBackground,
                borderColor: palette.tooltipBorder,
              }}
              labelStyle={{ color: palette.tooltipText }}
              itemStyle={{ color: palette.tooltipText }}
              formatter={(value, name) => [
                formatChartNumber(value, locale),
                typeof name === "string" ? name : String(name ?? ""),
              ]}
            />
            {currencies.length > 1 ? (
              <Legend wrapperStyle={{ color: palette.tooltipText, fontSize: 12 }} />
            ) : null}
            {currencies.map((currency, index) => (
              <Bar
                key={currency}
                dataKey={`amount_${currency}`}
                name={currency}
                fill={seriesColor(palette, index)}
                radius={[4, 4, 0, 0]}
              />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
    );

  const table = (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>{t("client")}</TableHead>
          <TableHead className="text-right">{t("hours")}</TableHead>
          <TableHead>{t("revenue")}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row) => (
          <TableRow key={row.group.key}>
            <TableCell className="font-medium">{row.label}</TableCell>
            <TableCell className="text-right">
              <DurationText seconds={BigInt(row.group.seconds)} />
            </TableCell>
            <TableCell>
              {row.group.amounts.length === 0 ? (
                <span className="text-muted-foreground">{t("none")}</span>
              ) : (
                <ul className="space-y-0.5">
                  {row.group.amounts.map((amount) => (
                    <li key={amount.currency}>{formatAmountDto(amount, locale)}</li>
                  ))}
                </ul>
              )}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );

  return (
    <ChartCard
      title={t("revenueByClient.title")}
      description={t("revenueByClient.description")}
      chart={chart}
      table={table}
      loading={loading}
    />
  );
}
