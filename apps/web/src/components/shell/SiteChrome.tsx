"use client";

import { usePathname } from "next/navigation";
import { TopBar } from "./TopBar";
import { BottomNav } from "./BottomNav";
import { Footer } from "./Footer";

export function SiteChrome({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const home = pathname === "/";
  return (
    <>
      <TopBar overlay={home} />
      <main id="icerik" tabIndex={-1} className={home ? "-mt-16 outline-none" : "outline-none"}>
        {children}
      </main>
      <Footer />
      <BottomNav />
    </>
  );
}
