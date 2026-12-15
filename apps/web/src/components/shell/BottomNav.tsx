"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Activity, Bell, BookOpen, LineChart, SlidersHorizontal } from "lucide-react";
import { cn } from "@/lib/cn";

const ITEMS = [
  { href: "/dashboard", label: "Panel", Icon: Activity },
  { href: "/history", label: "Geçmiş", Icon: LineChart },
  { href: "/alerts", label: "Alarmlar", Icon: Bell },
  { href: "/about", label: "Proje", Icon: BookOpen },
  { href: "/settings", label: "Ayarlar", Icon: SlidersHorizontal },
] as const;

/** Mobil alt navigasyon (başparmak erişimi). */
export function BottomNav() {
  const pathname = usePathname();
  return (
    <nav
      aria-label="Mobil menü"
      data-testid="bottom-nav"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-[color-mix(in_oklab,var(--c-abyss)_92%,transparent)] pb-[env(safe-area-inset-bottom)] backdrop-blur-md lg:hidden"
    >
      <ul className="mx-auto grid max-w-xl grid-cols-5">
        {ITEMS.map(({ href, label, Icon }) => {
          const active = pathname === href;
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex min-h-14 flex-col items-center justify-center gap-0.5 text-[0.74rem]",
                  active ? "text-riffle" : "text-mist",
                )}
              >
                <Icon className="size-5" aria-hidden />
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
