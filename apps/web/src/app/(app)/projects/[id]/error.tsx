"use client";

import { AppError } from "@/components/app-error";

export default function ProjectDetailError({
  reset,
}: {
  readonly error: Error & { readonly digest?: string };
  readonly reset: () => void;
}) {
  return <AppError reset={reset} />;
}
