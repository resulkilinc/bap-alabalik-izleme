"use client";

import { Info } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { cn } from "@/lib/cn";

/**
 * Erişilebilir bilgi ipucu: fareyle üzerine gelince, klavyeyle odaklanınca
 * veya dokununca açılır; Esc ile kapanır. İçerik ekran okuyucuya aria-describedby ile bağlıdır.
 */
export function InfoTip({
  label,
  children,
  className,
  align = "start",
}: {
  label: string;
  children: React.ReactNode;
  className?: string;
  align?: "center" | "end" | "start";
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    const onDown = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("pointerdown", onDown);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("pointerdown", onDown);
    };
  }, [open]);

  return (
    <span
      ref={ref}
      className={cn("relative inline-flex", className)}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <button
        type="button"
        className="grid size-7 place-items-center rounded-full text-mist hover:text-glacier"
        aria-label={label}
        aria-describedby={id}
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
      >
        <Info className="size-4" aria-hidden />
      </button>
      <span
        id={id}
        role="tooltip"
        className={cn(
          "pointer-events-none absolute top-full z-50 mt-2 w-72 max-w-[min(18rem,calc(100vw-3rem))] rounded-lg border border-line bg-raised p-3 text-left text-sm leading-snug text-glacier shadow-[0_12px_32px_rgba(2,10,18,0.45)]",
          align === "center" && "left-1/2 -translate-x-1/2",
          align === "end" && "right-0",
          align === "start" && "left-0",
          open ? "block" : "hidden",
        )}
      >
        {children}
      </span>
    </span>
  );
}
