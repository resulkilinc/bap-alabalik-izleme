"use client";

import { useId, useMemo, useState, useSyncExternalStore } from "react";
import { PARAMETER_META, TIME_ZONE_LABEL, type Parameter } from "@bap/shared";
import { useMediaQuery, usePrefersReducedMotion, useStore } from "@/lib/hooks";
import { useSeries } from "@/lib/useSeries";
import { EChart } from "./EChart";
import { buildSeriesOption, readThemeColors, seriesSummary, type ThemeColors } from "./chartOption";

export const RANGES = [
  { key: "15m", label: "15 dk", ms: 15 * 60_000 },
  { key: "1h", label: "1 sa", ms: 60 * 60_000 },
  { key: "6h", label: "6 sa", ms: 6 * 3600_000 },
  { key: "24h", label: "24 sa", ms: 24 * 3600_000 },
  { key: "7d", label: "7 gün", ms: 7 * 86400_000 },
  { key: "30d", label: "30 gün", ms: 30 * 86400_000 },
] as const;

let cachedColors: { theme: string; colors: ThemeColors } | null = null;
function subscribeTheme(cb: () => void) {
  const obs = new MutationObserver(cb);
  obs.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  return () => obs.disconnect();
}
export function useThemeColors(): ThemeColors | null {
  return useSyncExternalStore(
    subscribeTheme,
    () => {
      const theme = document.documentElement.dataset.theme ?? "dark";
      if (!cachedColors || cachedColors.theme !== theme) cachedColors = { theme, colors: readThemeColors() };
      return cachedColors.colors;
    },
    () => null,
  );
}

export function MainChart({
  defaultParameter = "temperature",
  defaultRange = "1h",
  compact = false,
  height,
}: {
  defaultParameter?: Parameter;
  defaultRange?: (typeof RANGES)[number]["key"];
  compact?: boolean;
  height?: number;
}) {
  const [parameter, setParameter] = useState<Parameter>(defaultParameter);
  const [rangeKey, setRangeKey] = useState<(typeof RANGES)[number]["key"]>(defaultRange);
  const range = RANGES.find((r) => r.key === rangeKey)!;
  const hasEc = useStore((s) => s.latest?.ecUsCm != null);
  const params: Parameter[] = hasEc ? ["temperature", "ph", "tds", "ec"] : ["temperature", "ph", "tds"];
  const settings = useStore((s) => s.settings);
  const alerts = useStore((s) => s.alerts);
  const colors = useThemeColors();
  const reduced = usePrefersReducedMotion();
  const mobile = useMediaQuery("(max-width: 640px)");
  const series = useSeries({ parameter, rangeMs: range.ms });
  const tabsId = useId();

  const option = useMemo(
    () =>
      colors
        ? buildSeriesOption({
            parameter,
            points: series.points,
            gaps: series.gaps,
            from: series.from,
            to: series.to,
            settings,
            alerts,
            colors,
            compact: compact || mobile,
            animate: !reduced,
            showZoom: !compact,
          })
        : null,
    [colors, parameter, series, settings, alerts, compact, mobile, reduced],
  );

  const summary = seriesSummary(parameter, series.points);

  return (
    <section aria-labelledby={`${tabsId}-title`} className="surface flex min-w-0 flex-col p-4 sm:p-5" data-testid="main-chart">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <h2 id={`${tabsId}-title`} className="text-lg font-semibold">
          Zaman serisi
        </h2>
        <div role="tablist" aria-label="Parametre" className="segmented">
          {params.map((p) => (
            <button
              key={p}
              role="tab"
              type="button"
              aria-selected={parameter === p}
              aria-controls={`${tabsId}-panel`}
              onClick={() => setParameter(p)}
            >
              {PARAMETER_META[p].shortLabel}
            </button>
          ))}
        </div>
      </div>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="segmented max-w-full overflow-x-auto" role="group" aria-label="Zaman aralığı">
          {RANGES.map((r) => (
            <button key={r.key} type="button" aria-pressed={rangeKey === r.key} onClick={() => setRangeKey(r.key)}>
              {r.label}
            </button>
          ))}
        </div>
        <p className="text-xs text-mist">
          Saatler {TIME_ZONE_LABEL}
          {series.bucketMs > 5000 && !series.raw ? `, ${Math.round(series.bucketMs / 60000) || "<1"} dk ortalama` : ", ham veri"}
        </p>
      </div>
      <div id={`${tabsId}-panel`} role="tabpanel" className="relative flex-1" style={{ minHeight: height ?? (compact ? 220 : 340) }}>
        <div className="absolute inset-0">
          {option ? (
            <EChart option={option} height="100%" label={`${PARAMETER_META[parameter].label} grafiği. ${summary}`} />
          ) : (
            <div className="skeleton h-full" />
          )}
        </div>
        {series.loading && <div className="absolute inset-x-0 top-0 h-0.5 animate-pulse bg-riffle" aria-hidden />}
        {series.error && (
          <p role="alert" className="absolute inset-0 grid place-items-center rounded-lg bg-abyss/80 p-4 text-center text-sm">
            {series.error}. Bağlantıyı kontrol edip aralığı yeniden seçin.
          </p>
        )}
        {!series.loading && !series.error && series.points.every((p) => p.avg === null) && (
          <p className="absolute inset-0 grid place-items-center text-sm text-mist">Bu aralıkta ölçüm yok.</p>
        )}
      </div>
      <p className="mt-2 text-sm text-mist" data-testid="chart-summary">
        {summary}
        <span className="ml-1">
          Kesikli çizgiler eşikleri, renkli alanlar alarm sürelerini, gri alanlar veri gelmeyen aralıkları gösterir.
        </span>
      </p>
    </section>
  );
}
