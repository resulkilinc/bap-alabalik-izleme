"use client";

import { useEffect, useRef, useState } from "react";
import { formatNumber } from "@bap/shared";
import { usePrefersReducedMotion } from "@/lib/hooks";

/**
 * Yeni değere yumuşak geçiş (600 ms). Sürekli zıplama yok; yalnızca yeni veri gelince bir kez çalışır.
 * Hareket azaltma tercihinde değer doğrudan yazılır.
 */
export function AnimatedNumber({ value, digits, className }: { value: number | null; digits: number; className?: string }) {
  const reduced = usePrefersReducedMotion();
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  const raf = useRef<number | null>(null);

  useEffect(() => {
    if (value === null || from.current === null || reduced) {
      from.current = value;
      setShown(value);
      return;
    }
    const start = performance.now();
    const a = from.current;
    const b = value;
    const step = (t: number) => {
      const k = Math.min(1, (t - start) / 600);
      const e = 1 - Math.pow(1 - k, 3);
      setShown(a + (b - a) * e);
      if (k < 1) raf.current = requestAnimationFrame(step);
      else from.current = b;
    };
    raf.current = requestAnimationFrame(step);
    return () => {
      if (raf.current) cancelAnimationFrame(raf.current);
      from.current = b;
    };
  }, [value, reduced]);

  return <span className={className}>{formatNumber(shown, digits)}</span>;
}
