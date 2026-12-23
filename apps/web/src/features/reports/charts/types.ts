import type { AppRouter } from "@fairhour/api";
import type { inferRouterOutputs } from "@trpc/server";

export type ChartsRouterOutputs = inferRouterOutputs<AppRouter>;

/** One currency's effective rate as returned by `reports.effectiveRate`. */
export type EffectiveRateDto = ChartsRouterOutputs["reports"]["effectiveRate"][number];

/** One project budget's burn as returned by `reports.budgetBurn`. */
export type BudgetBurnDto = ChartsRouterOutputs["reports"]["budgetBurn"][number];
