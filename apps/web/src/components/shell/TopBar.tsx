"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Bell, MonitorPlay } from "lucide-react";
import { cn } from "@/lib/cn";
import { useStore } from "@/lib/hooks";
import { ConnectionPill, SourceBadge } from "@/components/status";
import { ThemeToggle } from "./ThemeToggle";
import { DeviceSelect } from "./DeviceSelect";
import { Wordmark } from "./Wordmark";

export const NAV = [
  { href: "/dashboard", label: "Canlı panel" },
  { href: "/history", label: "Geçmiş" },
  { href: "/alerts", label: "Alarmlar" },
  { href: "/about", label: "Proje" },
  { href: "/settings", label: "Ayarlar" },
] as const;

export function TopBar({ overlay = false }: { overlay?: boolean }) {
  const pathname = usePathname();
  const activeAlerts = useStore((s) => s.alerts.filter((a) => a.endedAt === null && a.acknowledgedAt === null).length);

  return (
    <header
      className={cn(
        "sticky top-0 z-40 w-full border-b pt-[env(safe-area-inset-top)]",
        overlay
          ? "border-transparent bg-gradient-to-b from-[color-mix(in_oklab,var(--c-abyss)_85%,transparent)] to-transparent"
          : "border-line bg-[color-mix(in_oklab,var(--c-abyss)_88%,transparent)] backdrop-blur-md",
      )}
    >
      <div className="mx-auto flex h-16 max-w-[1440px] items-center gap-3 px-4 sm:px-6">
        <Link href="/" className="mr-2 flex shrink-0 items-center rounded-md" title="Ana sayfa">
          <Wordmark />
        </Link>

        <nav aria-label="Ana menü" className="hidden lg:block">
          <ul className="flex items-center gap-1">
            {NAV.map((n) => {
              const active = pathname === n.href;
              return (
                <li key={n.href}>
                  <Link
                    href={n.href}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "whitespace-nowrap rounded-full px-3 py-2 text-sm transition-colors",
                      active ? "bg-raised text-glacier shadow-[inset_0_0_0_1px_var(--c-line)]" : "text-mist hover:text-glacier",
                    )}
                  >
                    {n.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>

        <div className="ml-auto flex items-center gap-1.5 sm:gap-2">
          <div className="hidden items-center gap-3 whitespace-nowrap md:flex">
            <SourceBadge className="whitespace-nowrap" />
            <ConnectionPill className="whitespace-nowrap" />
          </div>
          <DeviceSelect className="hidden 2xl:block" />
          <Link
            href="/alerts"
            className="btn btn-quiet btn-icon relative"
            aria-label={activeAlerts ? `Alarmlar: ${activeAlerts} onaylanmamış aktif alarm` : "Alarmlar: aktif alarm yok"}
          >
            <Bell className="size-5" aria-hidden />
            {activeAlerts > 0 && (
              <span className="num absolute right-1.5 top-1.5 grid min-w-4 place-items-center rounded-full bg-warn px-1 text-[0.68rem] font-bold leading-4 text-[#2a1d00]">
                {activeAlerts}
              </span>
            )}
          </Link>
          <ThemeToggle />
          <Link href="/presentation" className="btn btn-ghost hidden !px-3 sm:inline-flex xl:!px-4" data-testid="presentation-link">
            <MonitorPlay className="size-4" aria-hidden />
            Sunum modu
          </Link>
        </div>
      </div>
    </header>
  );
}
