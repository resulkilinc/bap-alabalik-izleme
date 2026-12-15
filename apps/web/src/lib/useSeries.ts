"use client";

import { useEffect, useMemo, useState } from "react";
import {
  bucketReadings,
  chooseBucketMs,
  demoSeriesSparse,
  findGaps,
  rawSeriesWithGaps,
  type Parameter,
  type SeriesPoint,
} from "@bap/shared";
import { api } from "./api";
import { useNow, useStore } from "./hooks";

const BUFFER_MS = 2 * 60 * 60 * 1000;
const RAW_GAP_MS = 30_000;

export interface SeriesResult {
  points: SeriesPoint[];
  gaps: [number, number][];
  bucketMs: number;
  raw: boolean;
  loading: boolean;
  error: string | null;
  from: number;
  to: number;
}

/**
 * Grafik verisi. Kısa aralıklar (≤ 2 sa) canlı tampondan anlık güncellenir;
 * uzun aralıklar sunucuda seyreltilir (her nokta istemciye gönderilmez).
 */
export function useSeries(opts: { parameter: Parameter; rangeMs?: number; from?: number; to?: number; maxPoints?: number }): SeriesResult {
  const { parameter, rangeMs, maxPoints = 900 } = opts;
  const live = rangeMs !== undefined;
  const tick = useNow(live && rangeMs! <= BUFFER_MS ? 5000 : 60_000);
  const source = useStore((s) => s.source);
  const deviceId = useStore((s) => s.deviceId);
  const readings = useStore((s) => s.readings);

  const to = live ? tick : (opts.to ?? tick);
  const from = live ? tick - rangeMs! : (opts.from ?? tick - 3600_000);
  const span = to - from;
  const fromBuffer = live && span <= BUFFER_MS;

  // Canlı tampondan (ham veri, boşluklar kırılır)
  const bufferResult = useMemo<SeriesResult | null>(() => {
    if (!fromBuffer) return null;
    const inRange = readings.filter((r) => r.t >= from && r.t <= to);
    const bucketMs = span > 30 * 60_000 ? chooseBucketMs(span, maxPoints) : 0;
    const points = bucketMs ? bucketReadings(inRange, parameter, from, to, bucketMs) : rawSeriesWithGaps(inRange, parameter, RAW_GAP_MS);
    return {
      points,
      gaps: findGaps(
        inRange.map((r) => r.t),
        RAW_GAP_MS,
        from,
        to,
      ),
      bucketMs: bucketMs || 5000,
      raw: !bucketMs,
      loading: false,
      error: null,
      from,
      to,
    };
    // readings değiştiğinde (yeni veri) yeniden hesaplanır
  }, [fromBuffer, readings, from, to, span, parameter, maxPoints]);

  const roundedFrom = Math.floor(from / 60_000) * 60_000;
  const roundedTo = Math.ceil(to / 60_000) * 60_000;

  // Demo, uzun aralık: deterministik üretici; her kovada birkaç örnek alınır (hiçbir şey kaydedilmez)
  const demoResult = useMemo<SeriesResult | null>(() => {
    if (fromBuffer || source !== "demo") return null;
    const bucketMs = chooseBucketMs(roundedTo - roundedFrom, maxPoints);
    const sample = demoSeriesSparse(roundedFrom, roundedTo, Math.max(5000, bucketMs / 4));
    const points = bucketReadings(sample, parameter, roundedFrom, roundedTo, bucketMs);
    const gaps = findGaps(
      points.filter((p) => p.n > 0).map((p) => p.t),
      bucketMs * 1.5,
      roundedFrom,
      roundedTo,
    );
    return { points, gaps, bucketMs, raw: false, loading: false, error: null, from: roundedFrom, to: roundedTo };
  }, [fromBuffer, source, parameter, roundedFrom, roundedTo, maxPoints]);

  // Gerçek veri, uzun aralık: sunucuda seyreltilmiş seri
  const key = `${deviceId}|${parameter}|${roundedFrom}|${roundedTo}|${maxPoints}`;
  const [remote, setRemote] = useState<{ key: string; result: SeriesResult } | null>(null);
  useEffect(() => {
    if (fromBuffer || source !== "real" || !deviceId) return;
    let cancelled = false;
    api
      .series(deviceId, parameter, roundedFrom, roundedTo, maxPoints)
      .then((res) => {
        if (!cancelled) setRemote({ key, result: { ...res, loading: false, error: null, from: roundedFrom, to: roundedTo } });
      })
      .catch((e: unknown) => {
        if (!cancelled)
          setRemote({
            key,
            result: {
              points: [],
              gaps: [],
              bucketMs: 0,
              raw: false,
              loading: false,
              error: e instanceof Error ? e.message : "Veri alınamadı",
              from: roundedFrom,
              to: roundedTo,
            },
          });
      });
    return () => {
      cancelled = true;
    };
  }, [fromBuffer, source, deviceId, parameter, roundedFrom, roundedTo, maxPoints, key]);

  if (bufferResult) return bufferResult;
  if (demoResult) return demoResult;
  if (source === "real" && !deviceId) return { points: [], gaps: [], bucketMs: 0, raw: false, loading: false, error: null, from, to };
  if (remote) return remote.key === key ? remote.result : { ...remote.result, loading: true };
  return { points: [], gaps: [], bucketMs: 0, raw: false, loading: true, error: null, from, to };
}
