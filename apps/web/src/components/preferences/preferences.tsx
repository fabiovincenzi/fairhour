"use client";

import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { useTheme } from "next-themes";
import { type ChangeEvent, useEffect, useId, useMemo, useState, useTransition } from "react";

import { setLocale, setTimeZone } from "@/app/actions/preferences";
import { locales } from "@/i18n/config";

const selectClassName =
  "mt-1 w-full rounded-md border border-input bg-background px-2 py-1.5 text-sm text-foreground";

function LocaleSwitcher() {
  const t = useTranslations("preferences");
  const locale = useLocale();
  const router = useRouter();
  const [value, setValue] = useState(locale);
  const [isPending, startTransition] = useTransition();
  const id = useId();
  const hintId = `${id}-hint`;
  const displayNames = useMemo(
    () => new Intl.DisplayNames([locale], { type: "language" }),
    [locale],
  );

  function handleChange(event: ChangeEvent<HTMLSelectElement>) {
    const nextLocale = event.target.value;
    setValue(nextLocale);
    startTransition(() => {
      void setLocale(nextLocale).then(() => {
        router.refresh();
      });
    });
  }

  return (
    <div>
      <label className="text-sm font-medium" htmlFor={id}>
        {t("language")}
      </label>
      <select
        id={id}
        data-testid="locale-select"
        aria-describedby={hintId}
        className={selectClassName}
        value={value}
        disabled={isPending}
        onChange={handleChange}
      >
        {locales.map((code) => (
          <option key={code} value={code}>
            {displayNames.of(code) ?? code}
          </option>
        ))}
      </select>
      <p id={hintId} className="mt-1 text-xs text-muted-foreground">
        {t("languageHint")}
      </p>
    </div>
  );
}

function TimeZoneSwitcher({
  timeZones,
  currentTimeZone,
}: {
  readonly timeZones: readonly string[];
  readonly currentTimeZone: string;
}) {
  const t = useTranslations("preferences");
  const router = useRouter();
  const [value, setValue] = useState(currentTimeZone);
  const [isPending, startTransition] = useTransition();
  const id = useId();
  const hintId = `${id}-hint`;

  function handleChange(event: ChangeEvent<HTMLSelectElement>) {
    const nextTimeZone = event.target.value;
    setValue(nextTimeZone);
    startTransition(() => {
      void setTimeZone(nextTimeZone).then(() => {
        router.refresh();
      });
    });
  }

  return (
    <div>
      <label className="text-sm font-medium" htmlFor={id}>
        {t("timeZone")}
      </label>
      <select
        id={id}
        data-testid="time-zone-select"
        aria-describedby={hintId}
        className={selectClassName}
        value={value}
        disabled={isPending}
        onChange={handleChange}
      >
        {timeZones.map((timeZone) => (
          <option key={timeZone} value={timeZone}>
            {timeZone}
          </option>
        ))}
      </select>
      <p id={hintId} className="mt-1 text-xs text-muted-foreground">
        {t("timeZoneHint")}
      </p>
    </div>
  );
}

function ThemeSwitcher() {
  const t = useTranslations("preferences");
  const { theme, setTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  const id = useId();

  useEffect(() => {
    setMounted(true);
  }, []);

  const value = mounted ? (theme ?? "system") : "system";

  return (
    <div>
      <label className="text-sm font-medium" htmlFor={id}>
        {t("theme")}
      </label>
      <select
        id={id}
        data-testid="theme-select"
        className={selectClassName}
        value={value}
        onChange={(event) => {
          setTheme(event.target.value);
        }}
      >
        <option value="system">{t("themeSystem")}</option>
        <option value="light">{t("themeLight")}</option>
        <option value="dark">{t("themeDark")}</option>
      </select>
    </div>
  );
}

export function Preferences({
  timeZones,
  currentTimeZone,
}: {
  readonly timeZones: readonly string[];
  readonly currentTimeZone: string;
}) {
  const t = useTranslations("preferences");

  return (
    <div className="flex flex-col gap-4">
      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        {t("title")}
      </p>
      <LocaleSwitcher />
      <TimeZoneSwitcher timeZones={timeZones} currentTimeZone={currentTimeZone} />
      <ThemeSwitcher />
    </div>
  );
}
