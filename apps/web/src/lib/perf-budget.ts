import { z } from "zod";

export const perfBudgetSchema = z.object({
  description: z.string(),
  defaultBytes: z.number().int().nonnegative(),
  routes: z.record(z.string(), z.number().int().nonnegative()),
});

export const routeBundleStatsSchema = z.array(
  z.object({
    route: z.string(),
    firstLoadUncompressedJsBytes: z.number().int().nonnegative(),
  }),
);

export type PerfBudget = z.infer<typeof perfBudgetSchema>;
export type RouteBundleStat = z.infer<typeof routeBundleStatsSchema>[number];

export interface PerfBudgetCheck {
  route: string;
  bytes: number;
  budgetBytes: number;
  exceededBy: number;
}

export function checkPerfBudget(
  budget: PerfBudget,
  stats: readonly RouteBundleStat[],
): PerfBudgetCheck[] {
  return stats.map((stat) => {
    const budgetBytes = budget.routes[stat.route] ?? budget.defaultBytes;
    return {
      route: stat.route,
      bytes: stat.firstLoadUncompressedJsBytes,
      budgetBytes,
      exceededBy: Math.max(0, stat.firstLoadUncompressedJsBytes - budgetBytes),
    };
  });
}
