"use client";

import { useId } from "react";
import { useLocale, useTranslations } from "next-intl";

export interface TaxPackOption {
  readonly id: string;
  readonly countries: readonly string[] | "any";
  readonly name: string;
  readonly description: string;
}

export interface PackSelectorProps {
  readonly packs: readonly TaxPackOption[];
  readonly selectedId: string;
  readonly onChange: (id: string) => void;
  readonly disabled?: boolean;
}

/** The regional-indicator emoji for an ISO 3166-1 alpha-2 country code. */
export function countryFlag(code: string): string {
  const letters = code.trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(letters)) return "";
  let flag = "";
  for (let index = 0; index < letters.length; index += 1) {
    flag += String.fromCodePoint(0x1f1e6 + letters.charCodeAt(index) - 65);
  }
  return flag;
}

/** The flag(s) of a pack: one per country, or a globe for the country-agnostic pack. */
export function packFlag(countries: readonly string[] | "any"): string {
  if (countries === "any") return "🌐";
  return countries
    .map((code) => countryFlag(code))
    .filter((flag) => flag !== "")
    .join(" ");
}

/** The localized country names announced for a pack's flag. */
export function packCountryLabel(
  countries: readonly string[] | "any",
  locale: string,
  anyLabel: string,
): string {
  if (countries === "any") return anyLabel;
  const displayNames = new Intl.DisplayNames([locale], { type: "region" });
  return countries
    .map((code) => {
      const normalized = code.trim().toUpperCase();
      try {
        return displayNames.of(normalized) ?? code;
      } catch {
        return code;
      }
    })
    .join(", ");
}

/** Choose the tax pack: every option shows its flag, localized name and description. */
export function PackSelector({ packs, selectedId, onChange, disabled = false }: PackSelectorProps) {
  const t = useTranslations("taxProfile");
  const locale = useLocale();
  const prefix = useId();

  return (
    <fieldset className="space-y-3">
      <legend className="text-sm font-medium text-foreground">{t("pack")}</legend>
      <p className="text-sm text-muted-foreground">{t("packHint")}</p>
      <div className="grid gap-3">
        {packs.map((pack) => {
          const nameId = `${prefix}-${pack.id}-name`;
          const descriptionId = `${prefix}-${pack.id}-description`;
          const checked = pack.id === selectedId;
          const countryLabel = packCountryLabel(pack.countries, locale, t("anyCountry"));
          return (
            <label
              key={pack.id}
              className={`flex cursor-pointer items-start gap-3 rounded-md border p-3 transition-colors ${
                checked ? "border-primary bg-accent/40" : "border-border hover:bg-muted/50"
              } ${disabled ? "cursor-not-allowed opacity-60" : ""}`}
            >
              <input
                type="radio"
                name={`${prefix}-pack`}
                value={pack.id}
                checked={checked}
                disabled={disabled}
                aria-labelledby={nameId}
                aria-describedby={descriptionId}
                className="mt-1"
                onChange={() => {
                  onChange(pack.id);
                }}
              />
              <span role="img" aria-label={countryLabel} className="text-xl leading-none">
                {packFlag(pack.countries)}
              </span>
              <span className="min-w-0 space-y-1">
                <span id={nameId} className="block text-sm font-medium text-foreground">
                  {pack.name}
                </span>
                <span id={descriptionId} className="block text-sm text-muted-foreground">
                  {pack.description}
                </span>
              </span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
