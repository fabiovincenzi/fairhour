import type { AppRouter } from "@fairhour/api";
import type { inferRouterInputs, inferRouterOutputs } from "@trpc/server";

export type EntriesRouterInputs = inferRouterInputs<AppRouter>;
export type EntriesRouterOutputs = inferRouterOutputs<AppRouter>;

export type EntryDto = EntriesRouterOutputs["entries"]["list"]["items"][number];
export type EntryCreatePayload = EntriesRouterInputs["entries"]["create"];
export type EntryUpdatePayload = EntriesRouterInputs["entries"]["update"];
export type EntryBulkUpdatePayload = EntriesRouterInputs["entries"]["bulkUpdate"];
export type ProjectOption = EntriesRouterOutputs["projects"]["list"]["items"][number];
export type TaskOption = EntriesRouterOutputs["tasks"]["list"]["items"][number];
export type TagOption = EntriesRouterOutputs["tags"]["list"]["items"][number];
