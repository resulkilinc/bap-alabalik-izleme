"use client";

import { useEffect, useRef, useState } from "react";
import type { EChartsCoreOption, ECharts } from "echarts/core";
import { cn } from "@/lib/cn";

type EchartsModule = typeof import("@/lib/echarts");
let loader: Promise<EchartsModule> | null = null;
const loadEcharts = () => (loader ??= import("@/lib/echarts"));

/**
 * ECharts sarmalayıcı: kütüphane yalnızca grafik görünür olduğunda yüklenir,
 * boyut değişimini izler, güncellemelerde tüm grafiği yeniden kurmaz.
 */
export function EChart({
  option,
  className,
  height = 320,
  label,
}: {
  option: EChartsCoreOption;
  className?: string;
  height?: number | string;
  label: string;
}) {
  const el = useRef<HTMLDivElement>(null);
  const chart = useRef<ECharts | null>(null);
  const [failed, setFailed] = useState(false);
  const latestOption = useRef(option);

  useEffect(() => {
    latestOption.current = option;
    chart.current?.setOption(option, { notMerge: true, lazyUpdate: true });
  }, [option]);

  useEffect(() => {
    let disposed = false;
    let ro: ResizeObserver | null = null;
    // Grafik ekrana girdiğinde ve tarayıcı boştayken yüklenir (ilk etkileşimi geciktirmez)
    const visible = new Promise<void>((resolve) => {
      if (!el.current || typeof IntersectionObserver === "undefined") return resolve();
      const io = new IntersectionObserver(
        (entries) => {
          if (entries.some((e) => e.isIntersecting)) {
            io.disconnect();
            resolve();
          }
        },
        { rootMargin: "200px" },
      );
      io.observe(el.current);
    });
    const idle = () =>
      new Promise<void>((resolve) => {
        const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number };
        if (w.requestIdleCallback) w.requestIdleCallback(() => resolve(), { timeout: 1200 });
        else setTimeout(resolve, 50);
      });
    visible
      .then(idle)
      .then(loadEcharts)
      .then(({ echarts }) => {
        if (disposed || !el.current) return;
        const c = echarts.init(el.current, undefined, { renderer: "canvas" });
        chart.current = c;
        c.setOption(latestOption.current, { notMerge: true });
        ro = new ResizeObserver(() => c.resize());
        ro.observe(el.current);
      })
      .catch(() => setFailed(true));
    return () => {
      disposed = true;
      ro?.disconnect();
      chart.current?.dispose();
      chart.current = null;
    };
  }, []);

  if (failed) {
    return (
      <div
        className={cn("grid place-items-center rounded-lg border border-dashed border-line text-sm text-mist", className)}
        style={{ height }}
      >
        Grafik bileşeni yüklenemedi. Sayfayı yenileyin.
      </div>
    );
  }
  return <div ref={el} role="img" aria-label={label} className={cn("w-full", className)} style={{ height }} />;
}
