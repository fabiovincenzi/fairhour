import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";

import { getSignedInUser } from "@/lib/auth/server";

/** Auth pages: centered, without the app shell. Signed-in users never see them. */
export default async function AuthLayout({ children }: { readonly children: ReactNode }) {
  if ((await getSignedInUser()) !== null) redirect("/");
  const t = await getTranslations("navigation");

  return (
    <main id="main-content" className="grid min-h-screen place-items-center px-4 py-10">
      <div className="w-full max-w-sm space-y-6">
        <p className="text-center">
          <span className="block text-xl font-semibold">{t("appName")}</span>
          <span className="block text-sm text-muted-foreground">{t("tagline")}</span>
        </p>
        {children}
      </div>
    </main>
  );
}
