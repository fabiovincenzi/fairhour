"use client";

import type { AppRouter } from "@fairhour/api";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createTRPCClient, httpBatchLink, routerType } from "@trpc/client";
import { useState, type ReactNode } from "react";

import { TRPCProvider } from "./client";

function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        // Queries are not retried automatically: an error toast should tell the user what
        // happened, and the explicit retry controls can ask the user to try again.
        retry: false,
        staleTime: 30_000,
      },
    },
  });
}

/**
 * The client-side tRPC and React Query providers. Mounted once at the root so every client
 * component shares the cache and the same `/api/trpc` connection.
 */
export function TrpcProvider({ children }: { readonly children: ReactNode }) {
  const [queryClient] = useState(createQueryClient);
  const [trpcClient] = useState(() =>
    createTRPCClient({
      router: routerType<AppRouter>(),
      links: [httpBatchLink({ url: "/api/trpc" })],
    }),
  );

  return (
    <QueryClientProvider client={queryClient}>
      <TRPCProvider trpcClient={trpcClient} queryClient={queryClient}>
        {children}
      </TRPCProvider>
    </QueryClientProvider>
  );
}
