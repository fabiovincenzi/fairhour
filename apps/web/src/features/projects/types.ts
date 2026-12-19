import type { AppRouter } from "@fairhour/api";
import type { inferRouterInputs, inferRouterOutputs } from "@trpc/server";

export type ProjectRouterInputs = inferRouterInputs<AppRouter>;
export type ProjectRouterOutputs = inferRouterOutputs<AppRouter>;

export type ProjectDto = ProjectRouterOutputs["projects"]["list"]["items"][number];
export type TaskDto = ProjectRouterOutputs["tasks"]["list"]["items"][number];
export type RateDto = ProjectRouterOutputs["rates"]["list"][number];
export type ResolvedRateDto = ProjectRouterOutputs["rates"]["resolve"];
export type BudgetDto = ProjectRouterOutputs["budgets"]["list"][number];
export type ClientDto = ProjectRouterOutputs["clients"]["list"]["items"][number];

export type ProjectPayload = ProjectRouterInputs["projects"]["create"];
export type TaskPayload = ProjectRouterInputs["tasks"]["create"];
export type RatePayload = ProjectRouterInputs["rates"]["set"];
export type BudgetPayload = ProjectRouterInputs["budgets"]["upsert"];

export type BillingMode = ProjectDto["billingMode"];
export type RoundingKind = ProjectDto["roundingKind"];
export type RoundingDirection = NonNullable<ProjectDto["roundingDirection"]>;
export type RoundingScope = ProjectDto["roundingScope"];
export type RateUnit = RateDto["unit"];
