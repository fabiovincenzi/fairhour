"use client";

import { useQuery } from "@tanstack/react-query";

import { RateInheritance } from "./rate-inheritance";
import type { RateUnit } from "./types";
import { useTRPC } from "@/lib/trpc/client";

export interface RateStatusProps {
  readonly clientId: string;
  readonly projectId?: string;
  readonly taskId?: string;
  readonly unit: RateUnit;
  readonly context: "project" | "task";
}

/** Resolves the applicable rate for a project or task through the API. */
export function RateStatus({ clientId, projectId, taskId, unit, context }: RateStatusProps) {
  const trpc = useTRPC();
  const input = {
    clientId,
    unit,
    ...(projectId === undefined ? {} : { projectId }),
    ...(taskId === undefined ? {} : { taskId }),
  };
  const query = useQuery(trpc.rates.resolve.queryOptions(input));

  return <RateInheritance context={context} resolved={query.data} loading={query.isLoading} />;
}
