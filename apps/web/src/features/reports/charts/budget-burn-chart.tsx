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
  Rectangle,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  type BarShapeProps,
} from "recharts";

import { formatThresholdPercent } from "../../projects/format";
import { formatAmountDto } from "../totals";
import { ChartCard } from "./chart-card";
import { CHART_HEIGHT, decimalToChartPercent, formatChartPercent } from "./chart-data";
import { seriesColor } from "./palette";
import type { BudgetBurnDto } from "./types";
import { useChartPalette } from "./use-chart-palette";

export interface BudgetProjectName {
  readonly id: string;
  readonly name: string;
}

interface BudgetChartRow {
  readonly fill: string;
}

function isBudgetChartRow(value: unknown): value is BudgetChartRow {
  return (
    typeof value === "object" && value !== null && "fill" in value && typeof value.fill === "string"
  );
}

export interface BudgetBurnChartProps {
  readonly burns: readonly BudgetBurnDto[];
  readonly projects: readonly BudgetProjectName[];
  readonly locale: string;
  readonly loading?: boolean;
}

/** Budget consumption during the report period, with exact amounts in the table view. */
export function BudgetBurnChart({
  burns,
  projects,
  locale,
  loading = false,
}: BudgetBurnChartProps) {
  const t = useTranslations("reports.charts");
  const palette = useChartPalette();
  const projectNames = new Map(projects.map((project) => [project.id, project.name]));

  const rows = burns.map((burn) => {
    const projectName = projectNames.get(burn.projectId) ?? burn.projectId;
    const kindLabel =
      burn.kind === "hours" ? t("budgetBurn.hoursBudget") : t("budgetBurn.amountBudget");
    const ratio = decimalToChartPercent(burn.ratio);
    return {
      key: burn.budgetId,
      burn,
      projectName,
      kindLabel,
      label: t("budgetBurn.itemLabel", { project: projectName, kind: kindLabel }),
      ratioPercent: ratio,
      ratioLabel: formatThresholdPercent(burn.ratio),
      fill:
        ratio >= 100
          ? palette.danger
          : burn.crossed.length > 0
            ? palette.warning
            : seriesColor(palette, 0),
    };
  });

  function renderBarShape(props: BarShapeProps) {
    const payload: unknown = props.payload;
    const fill = isBudgetChartRow(payload) ? payload.fill : seriesColor(palette, 0);
    return (
      <Rectangle
        x={props.x}
        y={props.y}
        width={props.width}
        height={props.height}
        radius={[0, 4, 4, 0]}
        fill={fill}
      />
    );
  }

  const chart =
    rows.length === 0 ? (
      <p className="text-sm text-muted-foreground">{t("budgetBurn.empty")}</p>
    ) : (
      <div
        role="img"
        aria-label={t("budgetBurn.ariaLabel")}
        className="w-full"
        style={{ height: CHART_HEIGHT }}
      >
        <ResponsiveContainer
          width="100%"
          height="100%"
          initialDimension={{ width: 640, height: CHART_HEIGHT }}
        >
          <BarChart
            layout="vertical"
            data={rows}
            margin={{ top: 8, right: 24, bottom: 8, left: 8 }}
          >
            <CartesianGrid strokeDasharray="3 3" stroke={palette.grid} horizontal={false} />
            <XAxis
              type="number"
              stroke={palette.axis}
              tick={{ fill: palette.axis, fontSize: 12 }}
              tickLine={false}
              tickFormatter={(value: number) => formatChartPercent(value, locale)}
              label={{
                value: t("budgetBurn.percentAxis"),
                position: "insideBottom",
                offset: -4,
                fill: palette.axis,
                fontSize: 12,
              }}
            />
            <YAxis
              type="category"
              dataKey="label"
              width={160}
              stroke={palette.axis}
              tick={{ fill: palette.axis, fontSize: 12 }}
              tickLine={false}
              axisLine={false}
            />
            <Tooltip
              cursor={{ fill: palette.grid, fillOpacity: 0.4 }}
              contentStyle={{
                backgroundColor: palette.tooltipBackground,
                borderColor: palette.tooltipBorder,
              }}
              labelStyle={{ color: palette.tooltipText }}
              itemStyle={{ color: palette.tooltipText }}
              formatter={(value) => formatChartPercent(value, locale)}
            />
            <Bar
              dataKey="ratioPercent"
              name={t("used")}
              fill={seriesColor(palette, 0)}
              shape={renderBarShape}
            />
          </BarChart>
        </ResponsiveContainer>
      </div>
    );

  const table = (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>{t("project")}</TableHead>
          <TableHead>{t("kind")}</TableHead>
          <TableHead className="text-right">{t("consumed")}</TableHead>
          <TableHead className="text-right">{t("budget")}</TableHead>
          <TableHead className="text-right">{t("remaining")}</TableHead>
          <TableHead className="text-right">{t("used")}</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map((row) => {
          const { burn } = row;
          const consumed =
            burn.kind === "hours" ? (
              <DurationText seconds={BigInt(burn.consumedSeconds)} />
            ) : burn.consumedAmount === null ? (
              t("none")
            ) : (
              formatAmountDto(burn.consumedAmount, locale)
            );
          const budget =
            burn.kind === "hours" ? (
              burn.budgetSeconds === null ? (
                t("none")
              ) : (
                <DurationText seconds={BigInt(burn.budgetSeconds)} />
              )
            ) : burn.budgetAmount === null ? (
              t("none")
            ) : (
              formatAmountDto(burn.budgetAmount, locale)
            );
          const remaining =
            burn.kind === "hours" ? (
              burn.remainingSeconds === null ? (
                t("none")
              ) : (
                <DurationText seconds={BigInt(burn.remainingSeconds)} />
              )
            ) : burn.remainingAmount === null ? (
              t("none")
            ) : (
              formatAmountDto(burn.remainingAmount, locale)
            );
          return (
            <TableRow key={row.key}>
              <TableCell className="font-medium">{row.projectName}</TableCell>
              <TableCell>{row.kindLabel}</TableCell>
              <TableCell className="text-right">
                {consumed}
                {burn.otherAmounts.length === 0 ? null : (
                  <ul
                    aria-label={t("budgetBurn.otherCurrencies")}
                    className="mt-0.5 text-xs text-muted-foreground"
                  >
                    {burn.otherAmounts.map((amount) => (
                      <li key={amount.currency}>{formatAmountDto(amount, locale)}</li>
                    ))}
                  </ul>
                )}
              </TableCell>
              <TableCell className="text-right">{budget}</TableCell>
              <TableCell className="text-right">{remaining}</TableCell>
              <TableCell className="text-right">{row.ratioLabel}</TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );

  return (
    <ChartCard
      title={t("budgetBurn.title")}
      description={t("budgetBurn.description")}
      chart={chart}
      table={table}
      loading={loading}
    />
  );
}
