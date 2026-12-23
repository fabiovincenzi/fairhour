"use client";

import { Button } from "@fairhour/ui";
import { useTranslations } from "next-intl";

export interface AppErrorProps {
  readonly reset: () => void;
}

/** The fallback shown by route error boundaries: a localized message and a retry action. */
export function AppError({ reset }: AppErrorProps) {
  const t = useTranslations("errors");

  return (
    <div
      role="alert"
      className="mx-auto max-w-md space-y-4 rounded-xl border border-border bg-card p-8 text-center"
    >
      <h1 className="text-xl font-semibold tracking-tight">{t("title")}</h1>
      <p className="text-sm text-muted-foreground">{t("unknown")}</p>
      <Button type="button" onClick={reset}>
        {t("retry")}
      </Button>
    </div>
  );
}
