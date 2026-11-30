import { getTimeZone } from "next-intl/server";
import type { ReactNode } from "react";

import { AppShell } from "@/components/app-shell";
import { listTimeZones } from "@/i18n/time-zones";

export default async function AppLayout({ children }: { readonly children: ReactNode }) {
  const timeZone = await getTimeZone();

  return (
    <AppShell timeZones={listTimeZones()} currentTimeZone={timeZone}>
      {children}
    </AppShell>
  );
}
