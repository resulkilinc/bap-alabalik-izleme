import type { AlertRecord, Classification, Severity } from "./alarm";
import { ALARM_PARAMETER_LABEL } from "./alarm";
import { getConnectionState, type ConnectionState } from "./connection";
import type { DeviceSettings } from "./settings";
import type { Reading } from "./telemetry";
import { readingValue } from "./telemetry";
import type { PrimaryParameter } from "./parameters";

export type Trend = "rising" | "falling" | "stable" | "unknown";
export type OverallStatus = "normal" | "caution" | "critical" | "sensor_error" | "offline" | "unknown";

export const OVERALL_LABEL: Record<OverallStatus, string> = {
  normal: "Normal",
  caution: "Dikkat",
  critical: "Kritik",
  sensor_error: "Sensör hatası",
  offline: "Bağlantı yok",
  unknown: "Veri bekleniyor",
};

/** 10 dakikada bu kadar değişim “stabil” sayılmaz */
const TREND_EPS: Record<PrimaryParameter, (ref: number) => number> = {
  temperature: () => 0.2,
  ph: () => 0.05,
  tds: (ref) => Math.max(2, ref * 0.02),
};

export const TREND_WINDOW_MS = 10 * 60 * 1000;

/** Son 10 dakikadaki doğrusal eğilimden yön (en küçük kareler). */
export function computeTrend(readings: readonly Reading[], p: PrimaryParameter, now: number): Trend {
  const pts: [number, number][] = [];
  for (const r of readings) {
    if (now - r.t > TREND_WINDOW_MS || r.t > now) continue;
    const v = readingValue(r, p);
    if (v !== null) pts.push([(r.t - now) / 60000, v]);
  }
  if (pts.length < 4) return "unknown";
  const n = pts.length;
  let sx = 0,
    sy = 0,
    sxx = 0,
    sxy = 0;
  for (const [x, y] of pts) {
    sx += x;
    sy += y;
    sxx += x * x;
    sxy += x * y;
  }
  const den = n * sxx - sx * sx;
  if (den === 0) return "unknown";
  const slopePerMin = (n * sxy - sx * sy) / den;
  const changeOver10 = slopePerMin * 10;
  const eps = TREND_EPS[p](sy / n);
  if (changeOver10 > eps) return "rising";
  if (changeOver10 < -eps) return "falling";
  return "stable";
}

export const TREND_LABEL: Record<Trend, string> = {
  rising: "yükseliyor",
  falling: "düşüyor",
  stable: "sabit",
  unknown: "belirsiz",
};

export interface RiskItem {
  parameter: PrimaryParameter | "connection";
  label: string;
  severity: Severity | "offline" | "watch";
  message: string;
  /** Eşik dışında kalma süresi (sn) */
  outsideForSec: number | null;
  trend: Trend;
  /** Alarm henüz başlamadı; ihlal süre şartını bekliyor */
  pending: boolean;
}

export interface RiskSummary {
  overall: OverallStatus;
  connection: ConnectionState;
  lastSeenAt: number | null;
  items: RiskItem[];
}

const RANK: Record<string, number> = { watch: 0, sensor_error: 1, caution: 2, critical: 3, offline: 4 };

/**
 * Şeffaf risk özeti: hangi parametre, ne kadar süredir, hangi yönde, son bağlantı ne zaman.
 * Kara kutu puan üretilmez.
 */
export function buildRiskSummary(args: {
  activeAlerts: readonly AlertRecord[];
  latest: Reading | null;
  recent: readonly Reading[];
  classifications: Partial<Record<PrimaryParameter, Classification>>;
  lastSeenAt: number | null;
  now: number;
  settings: DeviceSettings;
}): RiskSummary {
  const { activeAlerts, recent, classifications, lastSeenAt, now, settings } = args;
  const connection = getConnectionState(lastSeenAt, now, settings);
  const items: RiskItem[] = [];

  for (const a of activeAlerts) {
    if (a.endedAt !== null) continue;
    items.push({
      parameter: a.parameter,
      label: ALARM_PARAMETER_LABEL[a.parameter],
      severity: a.severity,
      message: a.message,
      outsideForSec: (now - a.startedAt) / 1000,
      trend: a.parameter === "connection" ? "unknown" : computeTrend(recent, a.parameter, now),
      pending: false,
    });
  }

  // Anlık eşik dışı ama henüz alarm süresi dolmamış parametreler
  for (const p of ["temperature", "ph", "tds"] as const) {
    const c = classifications[p];
    if (!c || c.level === "normal") continue;
    if (items.some((i) => i.parameter === p)) continue;
    items.push({
      parameter: p,
      label: ALARM_PARAMETER_LABEL[p],
      severity: "watch",
      message: `${c.message} — süre şartı bekleniyor`,
      outsideForSec: null,
      trend: computeTrend(recent, p, now),
      pending: true,
    });
  }

  if (connection === "offline" && !items.some((i) => i.parameter === "connection")) {
    items.push({
      parameter: "connection",
      label: "Bağlantı",
      severity: "offline",
      message: "Cihazdan veri alınamıyor; gösterilen değerler son bilinen değerlerdir",
      outsideForSec: lastSeenAt ? (now - lastSeenAt) / 1000 : null,
      trend: "unknown",
      pending: false,
    });
  }

  items.sort((a, b) => RANK[b.severity]! - RANK[a.severity]!);

  let overall: OverallStatus;
  if (connection === "never") overall = "unknown";
  else if (connection === "offline") overall = "offline";
  else if (items.some((i) => i.severity === "critical")) overall = "critical";
  else if (items.some((i) => i.severity === "caution")) overall = "caution";
  else if (items.some((i) => i.severity === "sensor_error")) overall = "sensor_error";
  else overall = "normal";

  return { overall, connection, lastSeenAt, items };
}
