"use client";

import { assertCurrencyCode, formatMoney, money } from "@fairhour/money";
import { useLocale, useTranslations } from "next-intl";

export interface CurrencyPreviewProps {
  readonly currency: string;
}

const PREVIEW_MINOR_UNITS = 123450n;

function formatPreview(currency: string, locale: string): string {
  try {
    return formatMoney(money(PREVIEW_MINOR_UNITS, assertCurrencyCode(currency)), locale);
  } catch {
    return currency;
  }
}

export function CurrencyPreview({ currency }: CurrencyPreviewProps) {
  const locale = useLocale();
  const t = useTranslations("clients.currency");
  const formatted = formatPreview(currency, locale);

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={t("previewLabel")}
      className="space-y-1 rounded-md border border-border bg-muted/40 px-3 py-2"
    >
      <p className="text-sm font-medium">{t("previewLabel")}</p>
      <p className="text-base font-semibold">{formatted}</p>
      <p className="text-sm text-muted-foreground">{t("previewHint")}</p>
    </div>
  );
}
