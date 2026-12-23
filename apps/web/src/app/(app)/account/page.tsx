import { parseEnv } from "@fairhour/api";
import { UserProfiles } from "@fairhour/db";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";

import { AccountForm } from "./account-form";
import { PasskeySettings } from "./passkey-settings";
import { listTimeZones } from "@/i18n/time-zones";
import { signInPath } from "@/lib/auth/paths";
import { getSignedInUser } from "@/lib/auth/server";
import { getDatabase } from "@/lib/db";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("account");
  return { title: t("title") };
}

export default async function AccountPage() {
  const user = await getSignedInUser();
  if (user === null) redirect(signInPath);
  const t = await getTranslations("account");
  const profile = await new UserProfiles(getDatabase().db).get(user.id);
  const timeZones = listTimeZones();
  const demoMode = parseEnv().DEMO_MODE;

  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">{t("title")}</h1>
        <p className="text-sm text-muted-foreground">{t("description")}</p>
      </header>
      <AccountForm
        name={profile.name}
        email={profile.email}
        locale={profile.locale}
        timeZone={profile.timeZone}
        timeZones={
          timeZones.includes(profile.timeZone) ? timeZones : [profile.timeZone, ...timeZones]
        }
      />
      {demoMode ? null : <PasskeySettings />}
    </div>
  );
}
