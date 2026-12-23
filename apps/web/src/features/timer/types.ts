import type { AppRouter } from "@fairhour/api";
import type { inferRouterInputs, inferRouterOutputs } from "@trpc/server";

type TimerRouterInputs = inferRouterInputs<AppRouter>;
type TimerRouterOutputs = inferRouterOutputs<AppRouter>;

export type TimerEntry = NonNullable<TimerRouterOutputs["timer"]["current"]>;
export type TimerStartInput = TimerRouterInputs["timer"]["start"];
