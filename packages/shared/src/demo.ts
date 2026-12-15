import type { DeviceSettings } from "./settings";
import { DEFAULT_SETTINGS } from "./settings";
import type { Reading } from "./telemetry";

/**
 * DEMO VERİ ÜRETİCİSİ
 * Zamanın saf (deterministik) fonksiyonudur: aynı an için her zaman aynı değeri üretir.
 * Bu sayede canlı akış, geçmiş grafikleri ve alarm geçmişi tutarlı olur ve
 * hiçbir şey veritabanına yazılmaz. Arayüzde daima “Demo veri” olarak etiketlenir.
 *
 * 30 dakikalık senaryo döngüsü (her saat :00 ve :30'da başlar):
 *   08:00–11:30  TDS'de kontrollü sıçrama (+%23)       → TDS Dikkat alarmı (her döngü)
 *   18:00–25:00  Sıcaklık 17 °C üzerine çıkar (≈18 °C) → Sıcaklık Dikkat alarmı (yalnızca :30 döngüsü, saatte bir)
 *   27:00–27:50  Bağlantı gecikmesi (veri gelmez)      → “Gecikmeli” durumu (her döngü)
 */

export const DEMO_DEVICE_ID = "DEMO-TRT-001";
export const DEMO_INTERVAL_MS = 5000;
export const DEMO_CYCLE_MS = 30 * 60 * 1000;
export const DEMO_TDS_BASELINE = 186;

export const DEMO_SETTINGS: DeviceSettings = { ...DEFAULT_SETTINGS, tdsBaseline: DEMO_TDS_BASELINE };

function hash(n: number): number {
  let x = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b);
  x ^= x >>> 13;
  x = Math.imul(x, 0xc2b2ae35);
  x ^= x >>> 16;
  return (x >>> 0) / 4294967295;
}

/** Yumuşak gürültü: [-1, 1] aralığında, `scaleMs` ölçeğinde sürekli. */
function smoothNoise(t: number, scaleMs: number, seed: number): number {
  const x = t / scaleMs;
  const i = Math.floor(x);
  const f = x - i;
  const u = f * f * (3 - 2 * f);
  const a = hash(i * 7919 + seed) * 2 - 1;
  const b = hash((i + 1) * 7919 + seed) * 2 - 1;
  return a + (b - a) * u;
}

/** 0→1→0 yumuşak darbe; [start, end] aralığında, kenarlarda `ramp` süresinde geçiş. */
function pulse(x: number, start: number, end: number, ramp: number): number {
  if (x <= start || x >= end) return 0;
  const up = Math.min(1, (x - start) / ramp);
  const down = Math.min(1, (end - x) / ramp);
  const k = Math.min(up, down);
  return k * k * (3 - 2 * k);
}

const MIN = 60 * 1000;

export function demoCyclePosition(t: number): number {
  return ((t % DEMO_CYCLE_MS) + DEMO_CYCLE_MS) % DEMO_CYCLE_MS;
}

/** Bu anda demo cihazı veri gönderiyor mu? (bağlantı gecikmesi senaryosu) */
export function demoIsGap(t: number): boolean {
  const x = demoCyclePosition(t);
  return x >= 27 * MIN && x < 27 * MIN + 50_000;
}

/** Verilen an için demo ölçümü (aralık dışı ise null). `t` 5 sn ızgarasına yuvarlanır. */
export function demoReading(tIn: number): Reading | null {
  const t = Math.floor(tIn / DEMO_INTERVAL_MS) * DEMO_INTERVAL_MS;
  if (demoIsGap(t)) return null;
  const x = demoCyclePosition(t);
  const warmCycle = Math.floor(t / DEMO_CYCLE_MS) % 2 === 1;

  const temperatureC =
    14.1 +
    0.55 * Math.sin((2 * Math.PI * t) / (6 * 60 * MIN)) +
    0.18 * smoothNoise(t, 7 * MIN, 11) +
    0.04 * smoothNoise(t, 25_000, 12) +
    (warmCycle ? 4.0 * pulse(x, 18 * MIN, 25 * MIN, 2.5 * MIN) : 0);

  const ph =
    7.24 + 0.06 * Math.sin((2 * Math.PI * t) / (90 * MIN)) + 0.03 * smoothNoise(t, 6 * MIN, 21) + 0.012 * smoothNoise(t, 20_000, 22);

  const tdsBase =
    DEMO_TDS_BASELINE +
    5 * Math.sin((2 * Math.PI * t) / (3 * 60 * MIN)) +
    2.2 * smoothNoise(t, 5 * MIN, 31) +
    0.8 * smoothNoise(t, 15_000, 32);
  const tdsPpm = tdsBase * (1 + 0.23 * pulse(x, 8 * MIN, 11.5 * MIN, 50_000));

  const ecUsCm = tdsPpm * 2 * (1 + 0.004 * smoothNoise(t, 40_000, 41));
  const rssi = Math.round(-62 + 4 * smoothNoise(t, 3 * MIN, 51));

  return {
    deviceId: DEMO_DEVICE_ID,
    t,
    temperatureC: Math.round(temperatureC * 100) / 100,
    ph: Math.round(ph * 1000) / 1000,
    tdsPpm: Math.round(tdsPpm * 10) / 10,
    ecUsCm: Math.round(ecUsCm),
    rssi,
    batteryV: null,
    sequence: Math.floor(t / DEMO_INTERVAL_MS) % 2147483647,
    sensorStatus: { temperature: "ok", ph: "ok", tds: "ok", ec: "ok" },
  };
}

/** [from, to] aralığındaki tüm demo ölçümleri (5 sn ızgarası). */
export function demoSeries(from: number, to: number): Reading[] {
  const out: Reading[] = [];
  const start = Math.ceil(from / DEMO_INTERVAL_MS) * DEMO_INTERVAL_MS;
  for (let t = start; t <= to; t += DEMO_INTERVAL_MS) {
    const r = demoReading(t);
    if (r) out.push(r);
  }
  return out;
}

/** Uzun aralıklar için seyreltilmiş demo serisi (her `stepMs`'de bir örnek). */
export function demoSeriesSparse(from: number, to: number, stepMs: number): Reading[] {
  const step = Math.max(DEMO_INTERVAL_MS, Math.round(stepMs / DEMO_INTERVAL_MS) * DEMO_INTERVAL_MS);
  const out: Reading[] = [];
  const start = Math.ceil(from / step) * step;
  for (let t = start; t <= to; t += step) {
    const r = demoReading(t);
    if (r) out.push(r);
  }
  return out;
}
