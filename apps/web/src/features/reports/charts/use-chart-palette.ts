"use client";

import { useTheme } from "next-themes";

import { chartPalette, type ChartPalette } from "./palette";

/** The chart palette for the current theme, falling back to light while theme resolves. */
export function useChartPalette(): ChartPalette {
  const { resolvedTheme } = useTheme();
  return chartPalette(resolvedTheme);
}
