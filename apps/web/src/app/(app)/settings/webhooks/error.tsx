"use client";

import { AppError } from "@/components/app-error";

export default function WebhooksError({
  reset,
}: {
  readonly error: Error & { readonly digest?: string };
  readonly reset: () => void;
}) {
  return <AppError reset={reset} />;
}
