"use client";

import type { AppRouter } from "@fairhour/api";
import { createTRPCContext } from "@trpc/tanstack-react-query";

/**
 * The typed React Query hooks for the API router. `AppRouter` is imported as a type, so the
 * browser bundle never includes a server router.
 */
export const { TRPCProvider, useTRPC } = createTRPCContext<AppRouter>();
