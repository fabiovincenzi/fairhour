import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { AuthForm } from "../auth-form";
import { firstParam, type SearchParams } from "../search-params";
import { safeCallbackPath } from "@/lib/auth/paths";
import { configuredProviders } from "@/lib/auth/server";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("auth");
  return { title: t("signUpTitle") };
}

export default async function SignUpPage({
  searchParams,
}: {
  readonly searchParams: SearchParams;
}) {
  const params = await searchParams;
  return (
    <AuthForm
      mode="sign-up"
      providers={configuredProviders()}
      callbackPath={safeCallbackPath(firstParam(params.next))}
      failed={firstParam(params.error) !== undefined}
    />
  );
}
