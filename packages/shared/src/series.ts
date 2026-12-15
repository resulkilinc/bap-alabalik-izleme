import type { Parameter, Reading } from "./telemetry";
import { readingValue } from "./telemetry";

/** Bir zaman kovasının özeti. Boş kova → avg=null (grafikte çizgi kırılır, veri boşluğu). */
export interface SeriesPoint {
  t: number;
  avg: number | null;
  min: number | null;
  max: number | null;
  /** Geçerli ölçüm sayısı */
  n: number;
  /** Bu kovada değeri null gelen (sensör hatası) ölçüm sayısı */
  err: number;
}

const NICE_STEPS_MS = [
  5_000,
  10_000,
  15_000,
  30_000,
  60_000,
  2 * 60_000,
  5 * 60_000,
  10 * 60_000,
  15 * 60_000,
  30 * 60_000,
  60 * 60_000,
  2 * 60 * 60_000,
  3 * 60 * 60_000,
  6 * 60 * 60_000,
];

/** Aralığı en fazla `maxPoints` kovaya bölen “güzel” kova boyu. */
export function chooseBucketMs(rangeMs: number, maxPoints = 1200): number {
  const raw = rangeMs / Math.max(1, maxPoints);
  return NICE_STEPS_MS.find((s) => s >= raw) ?? NICE_STEPS_MS[NICE_STEPS_MS.length - 1]!;
}

/** Ölçümleri kovalara böler (min/ort/maks). Ham veri korunur; yalnızca gösterim için seyreltilir. */
export function bucketReadings(readings: readonly Reading[], p: Parameter, from: number, to: number, bucketMs: number): SeriesPoint[] {
  const start = Math.floor(from / bucketMs) * bucketMs;
  const count = Math.max(0, Math.ceil((to - start) / bucketMs));
  const sums = new Float64Array(count);
  const mins = new Float64Array(count).fill(Infinity);
  const maxs = new Float64Array(count).fill(-Infinity);
  const ns = new Uint32Array(count);
  const errs = new Uint32Array(count);
  for (const r of readings) {
    if (r.t < start || r.t >= start + count * bucketMs) continue;
    const i = Math.floor((r.t - start) / bucketMs);
    const v = readingValue(r, p);
    if (v === null) {
      errs[i]!++;
      continue;
    }
    sums[i]! += v;
    ns[i]!++;
    if (v < mins[i]!) mins[i] = v;
    if (v > maxs[i]!) maxs[i] = v;
  }
  const out: SeriesPoint[] = [];
  for (let i = 0; i < count; i++) {
    const n = ns[i]!;
    out.push({
      t: start + i * bucketMs,
      avg: n ? sums[i]! / n : null,
      min: n ? mins[i]! : null,
      max: n ? maxs[i]! : null,
      n,
      err: errs[i]!,
    });
  }
  return out;
}

/**
 * Ham (seyreltilmemiş) seri: art arda iki ölçüm arasında `maxGapMs`'den uzun boşluk varsa
 * araya null eklenir, böylece eksik veri aralığı çizgiyle kapatılmaz.
 */
export function rawSeriesWithGaps(readings: readonly Reading[], p: Parameter, maxGapMs: number): SeriesPoint[] {
  const out: SeriesPoint[] = [];
  let prevT: number | null = null;
  for (const r of readings) {
    if (prevT !== null && r.t - prevT > maxGapMs) {
      out.push({ t: prevT + 1, avg: null, min: null, max: null, n: 0, err: 0 });
    }
    const v = readingValue(r, p);
    out.push({ t: r.t, avg: v, min: v, max: v, n: v === null ? 0 : 1, err: v === null ? 1 : 0 });
    prevT = r.t;
  }
  return out;
}

/** Veri boşluklarını [başlangıç, bitiş] aralıkları olarak döndürür (grafikte gri bant). */
export function findGaps(times: readonly number[], maxGapMs: number, from?: number, to?: number): [number, number][] {
  const gaps: [number, number][] = [];
  if (times.length === 0) {
    if (from !== undefined && to !== undefined) gaps.push([from, to]);
    return gaps;
  }
  if (from !== undefined && times[0]! - from > maxGapMs) gaps.push([from, times[0]!]);
  for (let i = 1; i < times.length; i++) {
    if (times[i]! - times[i - 1]! > maxGapMs) gaps.push([times[i - 1]!, times[i]!]);
  }
  const last = times[times.length - 1]!;
  if (to !== undefined && to - last > maxGapMs) gaps.push([last, to]);
  return gaps;
}

/** CSV hücresi kaçışlama (formül enjeksiyonuna karşı = + - @ ile başlayan metinler korunur). */
export function csvCell(v: string | number | null | undefined): string {
  if (v === null || v === undefined) return "";
  if (typeof v === "number") return Number.isFinite(v) ? String(v) : "";
  let s = v;
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  if (/[",\n\r;]/.test(s)) s = `"${s.replace(/"/g, '""')}"`;
  return s;
}
