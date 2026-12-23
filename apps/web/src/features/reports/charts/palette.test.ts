import { describe, expect, it } from "vitest";

import { chartPalette, darkChartPalette, lightChartPalette, seriesColor } from "./palette";

function luminance(hex: string): number {
  expect(hex).toMatch(/^#[0-9a-f]{6}$/);
  const [red = 0, green = 0, blue = 0] = [1, 3, 5].map((offset) => {
    const channel = Number.parseInt(hex.slice(offset, offset + 2), 16) / 255;
    return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

function contrast(left: string, right: string): number {
  const [lighter = 0, darker = 0] = [luminance(left), luminance(right)].sort((a, b) => b - a);
  return (lighter + 0.05) / (darker + 0.05);
}

describe("chart palettes", () => {
  it.each([
    ["light", lightChartPalette, ["#ffffff"]],
    ["dark", darkChartPalette, ["#020617", "#0f172a"]],
  ] as const)(
    "%s series and status colours stay readable on its surfaces",
    (_mode, palette, surfaces) => {
      for (const surface of surfaces) {
        for (const color of palette.series) {
          expect(contrast(color, surface), `${color} on ${surface}`).toBeGreaterThanOrEqual(3);
        }
        expect(contrast(palette.warning, surface)).toBeGreaterThanOrEqual(3);
        expect(contrast(palette.danger, surface)).toBeGreaterThanOrEqual(3);
      }
    },
  );

  it.each([
    ["light", lightChartPalette],
    ["dark", darkChartPalette],
  ] as const)("%s axis and tooltip text meet WCAG AA", (_mode, palette) => {
    expect(contrast(palette.axis, palette.tooltipBackground)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(palette.tooltipText, palette.tooltipBackground)).toBeGreaterThanOrEqual(4.5);
  });

  it("picks the dark palette only for the dark theme", () => {
    expect(chartPalette("dark")).toBe(darkChartPalette);
    expect(chartPalette("light")).toBe(lightChartPalette);
    expect(chartPalette(undefined)).toBe(lightChartPalette);
  });

  it("cycles series colours through the palette", () => {
    expect(seriesColor(lightChartPalette, 0)).toBe(lightChartPalette.series[0]);
    expect(seriesColor(lightChartPalette, lightChartPalette.series.length)).toBe(
      lightChartPalette.series[0],
    );
  });
});
