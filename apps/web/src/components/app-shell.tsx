"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

import {
  ClientsIcon,
  DashboardIcon,
  EntriesIcon,
  InvoicesIcon,
  type NavIcon,
  ProjectsIcon,
  ReportsIcon,
  SettingsIcon,
} from "@/components/icons";
import { AccountMenu, type AccountMenuUser } from "@/components/account-menu";
import { Preferences } from "@/components/preferences/preferences";
import { AppShortcuts } from "@/features/command-palette/app-shortcuts";
import { TimerProvider } from "@/features/timer/use-timer";
import { TimerWidget } from "@/features/timer/timer-widget";

const navItems: readonly { href: string; label: string; icon: NavIcon }[] = [
  { href: "/", label: "dashboard", icon: DashboardIcon },
  { href: "/clients", label: "clients", icon: ClientsIcon },
  { href: "/projects", label: "projects", icon: ProjectsIcon },
  { href: "/entries", label: "entries", icon: EntriesIcon },
  { href: "/invoices", label: "invoices", icon: InvoicesIcon },
  { href: "/reports", label: "reports", icon: ReportsIcon },
  { href: "/settings", label: "settings", icon: SettingsIcon },
];

function isActive(pathname: string, href: string): boolean {
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(`${href}/`);
}

function Brand() {
  const t = useTranslations("navigation");

  return (
    <div className="flex min-w-0 items-center gap-2">
      <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-primary text-primary-foreground">
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden
          className="size-5"
        >
          <circle cx="12" cy="12" r="8" />
          <path d="M12 8v4l2.5 1.5" />
        </svg>
      </span>
      <span className="min-w-0">
        <span className="block truncate font-semibold leading-tight">{t("appName")}</span>
        <span className="block truncate text-xs text-muted-foreground">{t("tagline")}</span>
      </span>
    </div>
  );
}

function NavList({
  pathname,
  variant,
}: {
  readonly pathname: string;
  readonly variant: "sidebar" | "bottom";
}) {
  const t = useTranslations("navigation");

  if (variant === "bottom") {
    return (
      <ul className="grid grid-cols-7">
        {navItems.map((item) => {
          const active = isActive(pathname, item.href);
          const Icon = item.icon;
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={`flex flex-col items-center gap-0.5 px-1 py-2 text-[10px] leading-tight ${
                  active ? "text-primary" : "text-muted-foreground"
                }`}
              >
                <Icon className="size-5" />
                <span className="w-full truncate text-center">{t(item.label)}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    );
  }

  return (
    <ul className="space-y-1">
      {navItems.map((item) => {
        const active = isActive(pathname, item.href);
        const Icon = item.icon;
        return (
          <li key={item.href}>
            <Link
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={`flex items-center gap-2 rounded-md px-3 py-2 text-sm font-medium ${
                active
                  ? "bg-accent text-accent-foreground"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground"
              }`}
            >
              <Icon className="size-4 shrink-0" />
              <span className="truncate">{t(item.label)}</span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

export function AppShell({
  children,
  timeZones,
  currentTimeZone,
  user,
}: {
  readonly children: ReactNode;
  readonly timeZones: readonly string[];
  readonly currentTimeZone: string;
  readonly user: AccountMenuUser;
}) {
  const pathname = usePathname();
  const t = useTranslations("navigation");

  return (
    <TimerProvider>
      <div className="min-h-screen bg-background text-foreground">
        <a
          href="#main-content"
          className="sr-only rounded-md bg-primary px-3 py-2 text-primary-foreground focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-50"
        >
          {t("skipToContent")}
        </a>

        <aside className="fixed inset-y-0 left-0 hidden w-64 flex-col border-r border-border bg-card lg:flex">
          <div className="flex h-16 items-center border-b border-border px-4">
            <Brand />
          </div>
          <nav aria-label={t("label")} className="flex-1 overflow-y-auto p-3">
            <NavList pathname={pathname} variant="sidebar" />
          </nav>
          <div className="space-y-4 border-t border-border p-4">
            <AccountMenu user={user} />
            <Preferences timeZones={timeZones} currentTimeZone={currentTimeZone} />
          </div>
        </aside>

        <div className="lg:pl-64">
          <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-3 border-b border-border bg-background/95 px-4 backdrop-blur lg:hidden">
            <Brand />
            <details className="relative shrink-0">
              <summary
                data-testid="preferences-toggle"
                className="cursor-pointer list-none rounded-md border border-input px-3 py-1.5 text-sm font-medium"
              >
                {t("openPreferences")}
              </summary>
              <div className="absolute right-0 top-11 z-30 w-72 space-y-4 rounded-lg border border-border bg-popover p-4 text-popover-foreground shadow-lg">
                <AccountMenu user={user} />
                <Preferences timeZones={timeZones} currentTimeZone={currentTimeZone} />
              </div>
            </details>
          </header>

          <div className="border-b border-border bg-card/40 px-4 py-2 sm:px-6 lg:px-8">
            <div className="mx-auto w-full max-w-5xl">
              <TimerWidget />
            </div>
          </div>

          <main
            id="main-content"
            className="mx-auto w-full max-w-5xl px-4 py-6 pb-24 sm:px-6 lg:px-8 lg:py-10 lg:pb-10"
          >
            {children}
          </main>
        </div>

        <nav
          aria-label={t("label")}
          className="fixed inset-x-0 bottom-0 z-20 border-t border-border bg-card lg:hidden"
        >
          <NavList pathname={pathname} variant="bottom" />
        </nav>

        <AppShortcuts />
      </div>
    </TimerProvider>
  );
}
