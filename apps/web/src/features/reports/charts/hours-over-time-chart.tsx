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

import type { ReportGroupBy } from "../filters";
import { formatGroupLabel } from "../totals";
import type { ReportGroupDto } from "../types";
import { ChartCard } from "./chart-card";
import { CHART_HEIGHT, formatChartNumber, secondsToChartHours, timeGroupByFor } from "./chart-data";
import { seriesColor } from "./palette";
import { useChartPalette } from "./use-chart-palette";

export interface HoursOverTimeChartProps {
  readonly groups: readonly ReportGroupDto[];
  readonly groupBy: ReportGroupBy;
  readonly locale: string;
  readonly loading?: boolean;
}

/** Tracked hours over time: total hours and billable hours per time group. */
export function HoursOverTimeChart({
  groups,
  groupBy,
  locale,
  loading = false,
}: HoursOverTimeChartProps) {
  const t = useTranslations("reports.charts");
  const tReports = useTranslations("reports");
  const palette = useChartPalette();
  const timeGroupBy = timeGroupByFor(groupBy);
  const unassignedLabel = tReports("groupNames.unassigned");
  const rows = groups.map((group) => ({
    group,
    label: formatGroupLabel(group, timeGroupBy, locale, unassignedLabel),
    hours: secondsToChartHours(group.seconds),
    billableHours: secondsToChartHours(group.billableSeconds),
  }));

  const chart =
    rows.length === 0 ? (
      <p className="text-sm text-muted-foreground">{t("hoursOverTime.empty")}</p>
    ) : (
      <div
        role="img"
        aria-label={t("hoursOverTime.ariaLabel")}
        className="w-full"
        style={{ height: CHART_HEIGHT }}
      >
        <ResponsiveContainer
          width="100%"
          height="100%"
          initialDimension={{ width: 640, height: CHART_HEIGHT }}
        >
          <BarChart data={rows} margin={{ top: 8, right: 16, bottom: 8, left: 0 }}>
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
              width={40}
              allowDecimals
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
            <Legend wrapperStyle={{ color: palette.tooltipText, fontSize: 12 }} />
            <Bar
              dataKey="hours"
              name={t("hoursOverTime.totalSeries")}
              fill={seriesColor(palette, 0)}
              radius={[4, 4, 0, 0]}
            />
            <Bar
              dataKey="billableHours"
              name={t("hoursOverTime.billableSeries")}
              fill={seriesColor(palette, 1)}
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
          <TableHead>{t("group")}</TableHead>
          <TableHead className="text-right">{t("hours")}</TableHead>
          <TableHead className="text-right">{t("billableHours")}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row) => (
          <TableRow key={row.group.key}>
            <TableCell className="font-medium">{row.label}</TableCell>
            <TableCell className="text-right">
              <DurationText seconds={BigInt(row.group.seconds)} />
            </TableCell>
            <TableCell className="text-right">
              <DurationText seconds={BigInt(row.group.billableSeconds)} />
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );

  return (
    <ChartCard
      title={t("hoursOverTime.title")}
      description={t("hoursOverTime.description")}
      chart={chart}
      table={table}
      loading={loading}
    />
  );
}
