import type { AppRouter } from "@fairhour/api";
import type { inferRouterOutputs } from "@trpc/server";

export type BudgetRouterOutputs = inferRouterOutputs<AppRouter>;

export type BudgetDto = BudgetRouterOutputs["budgets"]["list"][number];
export type BudgetStatusDto = BudgetRouterOutputs["budgets"]["status"];
export type ProjectDto = BudgetRouterOutputs["projects"]["get"];
export type TimeEntryDto = BudgetRouterOutputs["entries"]["list"]["items"][number];
export type ResolvedRateDto = BudgetRouterOutputs["rates"]["resolve"];
