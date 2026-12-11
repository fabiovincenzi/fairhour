import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("navigation");
  return { title: t("settings") };
}

export default async function SettingsPage() {
  const navigation = await getTranslations("navigation");
  const tokens = await getTranslations("tokens");

  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">{navigation("settings")}</h1>
      </header>
      <ul className="divide-y rounded-md border">
        <li className="space-y-1 p-4">
          <Link
            href="/settings/tokens"
            className="text-sm font-medium text-primary underline-offset-4 hover:underline"
          >
            {tokens("title")}
          </Link>
          <p className="text-sm text-muted-foreground">{tokens("description")}</p>
        </li>
      </ul>
    </div>
  );
}
