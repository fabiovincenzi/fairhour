"use client";

import { Button } from "@fairhour/ui";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { authClient } from "@/lib/auth/client";
import { signInPath } from "@/lib/auth/paths";

export interface AccountMenuUser {
  readonly name: string;
  readonly email: string;
}

/** The signed-in user, a link to the account page and the sign-out button. */
export function AccountMenu({ user }: { readonly user: AccountMenuUser }) {
  const t = useTranslations("auth");
  const router = useRouter();
  const [pending, setPending] = useState(false);

  async function signOut() {
    setPending(true);
    await authClient.signOut();
    router.replace(signInPath);
    router.refresh();
  }

  return (
    <div className="space-y-2">
      <div className="min-w-0">
        <p className="truncate text-sm font-medium">{user.name}</p>
        <p className="truncate text-xs text-muted-foreground">{user.email}</p>
      </div>
      <div className="flex gap-2">
        <Button asChild variant="outline" size="sm">
          <Link href="/account">{t("account")}</Link>
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={pending}
          onClick={() => void signOut()}
        >
          {t("signOut")}
        </Button>
      </div>
    </div>
  );
}
