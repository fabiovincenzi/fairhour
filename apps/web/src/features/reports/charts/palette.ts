export interface ChartPalette {
  readonly series: readonly string[];
  readonly grid: string;
  readonly axis: string;
  readonly tooltipBackground: string;
  readonly tooltipBorder: string;
  readonly tooltipText: string;
  readonly warning: string;
  readonly danger: string;
}

/**
 * Chart colours for the light theme. Series and status colours reach at least 3:1 contrast
 * against the card and page backgrounds (WCAG 1.4.11); axis and tooltip text reach 4.5:1.
 */
export const lightChartPalette: ChartPalette = {
  series: ["#0f766e", "#0369a1", "#b45309", "#15803d", "#b91c1c", "#475569"],
  grid: "#e2e8f0",
  axis: "#475569",
  tooltipBackground: "#ffffff",
  tooltipBorder: "#cbd5e1",
  tooltipText: "#0f172a",
  warning: "#b45309",
  danger: "#b91c1c",
};

/**
 * Chart colours for the dark theme. Series and status colours reach at least 3:1 contrast
 * against the dark card and page backgrounds (WCAG 1.4.11); axis and tooltip text reach 4.5:1.
 */
export const darkChartPalette: ChartPalette = {
  series: ["#2dd4bf", "#38bdf8", "#fbbf24", "#4ade80", "#f87171", "#cbd5e1"],
  grid: "#334155",
  axis: "#cbd5e1",
  tooltipBackground: "#1e293b",
  tooltipBorder: "#475569",
  tooltipText: "#f8fafc",
  warning: "#fbbf24",
  danger: "#f87171",
};

/** The chart palette for a resolved next-themes theme (`"dark"` or anything else = light). */
export function chartPalette(theme: string | undefined): ChartPalette {
  return theme === "dark" ? darkChartPalette : lightChartPalette;
}

/** The colour of a series, cycling through the palette. */
export function seriesColor(palette: ChartPalette, index: number): string {
  return palette.series[index % palette.series.length] ?? palette.tooltipText;
}
