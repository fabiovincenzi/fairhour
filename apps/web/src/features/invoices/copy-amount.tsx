"use client";

import { Button } from "@fairhour/ui";
import { useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";

export interface CopyAmountProps {
  /** The plain decimal amount copied to the clipboard, for example `1268.80`. */
  readonly value: string;
  /** Localized name of the amount, used in the button's accessible label. */
  readonly label: string;
}

function CopyIcon() {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <rect width="14" height="14" x="8" y="8" rx="2" ry="2" />
      <path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" />
    </svg>
  );
}

/** Small copy button for a plain decimal amount with an accessible confirmation. */
export function CopyAmount({ value, label }: CopyAmountProps) {
  const t = useTranslations("invoices.copy");
  const [status, setStatus] = useState<"idle" | "copied" | "error">("idle");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (timer.current !== null) clearTimeout(timer.current);
    },
    [],
  );

  async function copy(): Promise<void> {
    if (timer.current !== null) {
      clearTimeout(timer.current);
      timer.current = null;
    }
    try {
      await navigator.clipboard.writeText(value.trim());
      setStatus("copied");
    } catch {
      setStatus("error");
      return;
    }
    timer.current = setTimeout(() => {
      setStatus("idle");
    }, 2000);
  }

  return (
    <span className="inline-flex items-center gap-1">
      <Button
        type="button"
        variant="ghost"
        size="icon"
        className="size-7 shrink-0 text-muted-foreground hover:text-foreground"
        aria-label={t("label", { label })}
        onClick={() => void copy()}
      >
        <CopyIcon />
      </Button>
      {status === "idle" ? null : (
        <span
          role="status"
          aria-live="polite"
          className={
            status === "error"
              ? "whitespace-nowrap text-xs text-destructive"
              : "whitespace-nowrap text-xs text-muted-foreground"
          }
        >
          {status === "copied" ? t("copied") : t("failed")}
        </span>
      )}
    </span>
  );
}
