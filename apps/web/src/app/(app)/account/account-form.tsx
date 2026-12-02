"use client";

import { Button, FormField, Input } from "@fairhour/ui";
import { useLocale, useTranslations } from "next-intl";
import { useActionState, useMemo } from "react";

import { updateAccount, type AccountFormState } from "./actions";
import { locales } from "@/i18n/config";

export interface AccountFormProps {
  readonly name: string;
  readonly email: string;
  readonly locale: string;
  readonly timeZone: string;
  readonly timeZones: readonly string[];
}

const selectClassName =
  "flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

const initialState: AccountFormState = { status: "idle" };

export function AccountForm({ name, email, locale, timeZone, timeZones }: AccountFormProps) {
  const t = useTranslations("account");
  const uiLocale = useLocale();
  const [state, formAction, pending] = useActionState(updateAccount, initialState);
  const displayNames = useMemo(
    () => new Intl.DisplayNames([uiLocale], { type: "language" }),
    [uiLocale],
  );

  return (
    <form action={formAction} className="max-w-md space-y-4">
      <FormField label={t("name")} required>
        <Input name="name" defaultValue={name} autoComplete="name" required maxLength={120} />
      </FormField>
      <FormField label={t("email")} description={t("emailHint")}>
        <Input name="email" type="email" value={email} readOnly />
      </FormField>
      <FormField label={t("language")}>
        <select name="locale" defaultValue={locale} className={selectClassName}>
          {locales.map((code) => (
            <option key={code} value={code}>
              {displayNames.of(code) ?? code}
            </option>
          ))}
        </select>
      </FormField>
      <FormField label={t("timeZone")}>
        <select name="timeZone" defaultValue={timeZone} className={selectClassName}>
          {timeZones.map((zone) => (
            <option key={zone} value={zone}>
              {zone}
            </option>
          ))}
        </select>
      </FormField>
      <div className="flex items-center gap-3">
        <Button type="submit" disabled={pending}>
          {pending ? t("saving") : t("save")}
        </Button>
        <p role="status" className="text-sm text-muted-foreground">
          {state.status === "saved" ? t("saved") : null}
          {state.status === "invalid" ? t("invalid") : null}
        </p>
      </div>
    </form>
  );
}
