import { Card, CardContent, CardDescription, CardHeader } from "@fairhour/ui";
import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";

import { firstParam, type SearchParams } from "../search-params";
import { signInPath } from "@/lib/auth/paths";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("auth");
  return { title: t("checkEmailTitle") };
}

export default async function CheckEmailPage({
  searchParams,
}: {
  readonly searchParams: SearchParams;
}) {
  const t = await getTranslations("auth");
  const email = firstParam((await searchParams).email)?.slice(0, 254);

  return (
    <Card>
      <CardHeader>
        <h1 className="text-xl font-semibold leading-tight">{t("checkEmailTitle")}</h1>
        <CardDescription>
          {email === undefined || email === ""
            ? t("checkEmailDescriptionNoEmail")
            : t("checkEmailDescription", { email })}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <Link
          href={signInPath}
          className="text-sm font-medium text-primary underline-offset-4 hover:underline"
        >
          {t("useDifferentEmail")}
        </Link>
      </CardContent>
    </Card>
  );
}
