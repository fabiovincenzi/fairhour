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
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import { formatAmountDto } from "../totals";
import { ChartCard } from "./chart-card";
import { CHART_HEIGHT, formatChartNumber, moneyDtoToChartNumber } from "./chart-data";
import { seriesColor } from "./palette";
import type { EffectiveRateDto } from "./types";
import { useChartPalette } from "./use-chart-palette";

export interface EffectiveRateChartProps {
  readonly rates: readonly EffectiveRateDto[];
  readonly locale: string;
  readonly loading?: boolean;
}

/** Effective hourly rate per currency, with exact amounts and rates in the table view. */
export function EffectiveRateChart({ rates, locale, loading = false }: EffectiveRateChartProps) {
  const t = useTranslations("reports.charts");
  const palette = useChartPalette();
  const chartData = rates.map((row) => ({
    label: row.currency,
    rate: row.rate === null ? null : moneyDtoToChartNumber(row.rate),
  }));

  const chart =
    rates.length === 0 ? (
      <p className="text-sm text-muted-foreground">{t("effectiveRate.empty")}</p>
    ) : (
      <div
        role="img"
        aria-label={t("effectiveRate.ariaLabel")}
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
              formatter={(value) => formatChartNumber(value, locale)}
            />
            <Bar
              dataKey="rate"
              name={t("rate")}
              fill={seriesColor(palette, 0)}
              radius={[4, 4, 0, 0]}
            />
          </BarChart>
        </ResponsiveContainer>
      </div>
    );

  const table = (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>{t("currency")}</TableHead>
          <TableHead className="text-right">{t("billableHours")}</TableHead>
          <TableHead>{t("amount")}</TableHead>
          <TableHead>{t("rate")}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rates.map((row) => (
          <TableRow key={row.currency}>
            <TableCell className="font-medium">{row.currency}</TableCell>
            <TableCell className="text-right">
              <DurationText seconds={BigInt(row.seconds)} />
            </TableCell>
            <TableCell>{formatAmountDto(row.amount, locale)}</TableCell>
            <TableCell>
              {row.rate === null
                ? t("none")
                : t("effectiveRate.perHour", { rate: formatAmountDto(row.rate, locale) })}
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );

  return (
    <ChartCard
      title={t("effectiveRate.title")}
      description={t("effectiveRate.description")}
      chart={chart}
      table={table}
      loading={loading}
    />
  );
}
