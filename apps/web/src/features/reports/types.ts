import type { AppRouter } from "@fairhour/api";
import type { inferRouterOutputs } from "@trpc/server";

export type ReportsRouterOutputs = inferRouterOutputs<AppRouter>;

export type ReportGroupDto = ReportsRouterOutputs["reports"]["query"][number];

export interface FilterClient {
  readonly id: string;
  readonly name: string;
}

export interface FilterProject {
  readonly id: string;
  readonly name: string;
  readonly clientId: string;
}

export interface FilterTask {
  readonly id: string;
  readonly name: string;
  readonly projectId: string;
}

export interface FilterTag {
  readonly id: string;
  readonly name: string;
}
