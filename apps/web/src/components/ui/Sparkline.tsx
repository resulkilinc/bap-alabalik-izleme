"use client";

import { memo, useMemo } from "react";
import { readingValue, type Parameter, type Reading } from "@bap/shared";

/** Hafif SVG mini grafik. Veri boşluklarında çizgi kırılır. Bant (güvenli aralık) arka planda gösterilir. */
export const Sparkline = memo(function Sparkline({
  readings,
  parameter,
  color,
  windowMs = 30 * 60 * 1000,
  band,
  now,
}: {
  readings: readonly Reading[];
  parameter: Parameter;
  color: string;
  windowMs?: number;
  band?: { lower: number | null; upper: number | null };
  now: number;
}) {
  const W = 240;
  const H = 48;
  const d = useMemo(() => {
    const from = now - windowMs;
    const pts = readings.filter((r) => r.t >= from);
    const vals = pts.map((r) => readingValue(r, parameter)).filter((v): v is number => v !== null);
    if (vals.length < 2) return null;
    let lo = Math.min(...vals);
    let hi = Math.max(...vals);
    if (band?.lower != null && band.lower > lo - (hi - lo)) lo = Math.min(lo, band.lower);
    if (band?.upper != null && band.upper < hi + (hi - lo)) hi = Math.max(hi, band.upper);
    const pad = (hi - lo || Math.abs(hi) * 0.02 || 1) * 0.12;
    lo -= pad;
    hi += pad;
    const x = (t: number) => ((t - from) / windowMs) * W;
    const y = (v: number) => H - ((v - lo) / (hi - lo)) * H;
    let path = "";
    let prevT: number | null = null;
    for (const r of pts) {
      const v = readingValue(r, parameter);
      if (v === null) {
        prevT = null;
        continue;
      }
      const move = prevT === null || r.t - prevT > 30_000;
      path += `${move ? "M" : "L"}${x(r.t).toFixed(1)},${y(v).toFixed(1)}`;
      prevT = r.t;
    }
    const bandRect =
      band && band.lower != null && band.upper != null
        ? { y: Math.max(0, y(band.upper)), h: Math.max(0, Math.min(H, y(band.lower)) - Math.max(0, y(band.upper))) }
        : null;
    return { path, bandRect };
  }, [readings, parameter, windowMs, now, band]);

  if (!d) return <div className="h-12 w-full rounded bg-[color-mix(in_oklab,var(--c-line)_30%,transparent)]" aria-hidden />;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="h-12 w-full overflow-visible" aria-hidden>
      {d.bandRect && <rect x={0} width={W} y={d.bandRect.y} height={d.bandRect.h} fill={color} opacity={0.07} />}
      <path
        d={d.path}
        fill="none"
        stroke={color}
        strokeWidth={1.75}
        vectorEffect="non-scaling-stroke"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    </svg>
  );
});
