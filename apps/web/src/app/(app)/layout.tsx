import { redirect } from "next/navigation";
import { getTimeZone } from "next-intl/server";
import type { ReactNode } from "react";

import { AppShell } from "@/components/app-shell";
import { listTimeZones } from "@/i18n/time-zones";
import { signInPath } from "@/lib/auth/paths";
import { ensureWorkspace, getSignedInUser } from "@/lib/auth/server";

/**
 * Every app page requires a valid database session (the middleware only checks for the cookie).
 * The first visit after signing in creates the user's personal workspace.
 */
export default async function AppLayout({ children }: { readonly children: ReactNode }) {
  const user = await getSignedInUser();
  if (user === null) redirect(signInPath);
  await ensureWorkspace(user);
  const timeZone = await getTimeZone();

  return (
    <AppShell
      timeZones={listTimeZones()}
      currentTimeZone={timeZone}
      user={{ name: user.name, email: user.email }}
    >
      {children}
    </AppShell>
  );
}
