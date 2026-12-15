import type { DeviceSettings } from "./settings";
import type { Reading } from "./telemetry";
import { formatNumber } from "./format";
import type { PrimaryParameter } from "./parameters";

export type Severity = "caution" | "critical" | "sensor_error";
export type Level = "normal" | Severity;
export type AlarmParameter = PrimaryParameter | "connection";
export type Direction = "low" | "high" | "change" | "sudden" | null;

export const SEVERITY_LABEL: Record<Level | "offline", string> = {
  normal: "Normal",
  caution: "Dikkat",
  critical: "Kritik",
  sensor_error: "Sensör hatası",
  offline: "Bağlantı kesildi",
};

export const ALARM_PARAMETER_LABEL: Record<AlarmParameter, string> = {
  temperature: "Sıcaklık",
  ph: "pH",
  tds: "TDS",
  connection: "Bağlantı",
};

export interface Classification {
  level: Level;
  direction: Direction;
  value: number | null;
  lower: number | null;
  upper: number | null;
  message: string;
}

const isValueLevel = (l: Level) => l === "caution" || l === "critical";

/** Sıcaklık ve pH için bant sınıflandırması (histerezisli). */
function classifyBand(
  label: string,
  unit: string,
  digits: number,
  v: number | null,
  sensorFailed: boolean,
  b: { min: number; max: number; critMin: number; critMax: number; hyst: number },
  active: Level,
): Classification {
  if (v === null || sensorFailed) {
    return {
      level: "sensor_error",
      direction: null,
      value: null,
      lower: b.min,
      upper: b.max,
      message: `${label} sensöründen geçerli değer alınamıyor`,
    };
  }
  // Alarm aktifken çıkış için bant histerezis kadar daraltılır (titreşimi engeller)
  const hv = isValueLevel(active) ? b.hyst : 0;
  const hc = active === "critical" ? b.hyst : 0;
  const f = (x: number) => `${formatNumber(x, digits)}${unit ? " " + unit : ""}`;
  if (v < b.critMin + hc)
    return {
      level: "critical",
      direction: "low",
      value: v,
      lower: b.critMin,
      upper: b.critMax,
      message: `${label} kritik alt sınırın altında (${f(v)} < ${f(b.critMin)})`,
    };
  if (v > b.critMax - hc)
    return {
      level: "critical",
      direction: "high",
      value: v,
      lower: b.critMin,
      upper: b.critMax,
      message: `${label} kritik üst sınırın üzerinde (${f(v)} > ${f(b.critMax)})`,
    };
  if (v < b.min + hv)
    return {
      level: "caution",
      direction: "low",
      value: v,
      lower: b.min,
      upper: b.max,
      message: `${label} tercih bandının altında (${f(v)} < ${f(b.min)})`,
    };
  if (v > b.max - hv)
    return {
      level: "caution",
      direction: "high",
      value: v,
      lower: b.min,
      upper: b.max,
      message: `${label} tercih bandının üzerinde (${f(v)} > ${f(b.max)})`,
    };
  return { level: "normal", direction: null, value: v, lower: b.min, upper: b.max, message: `${label} ayarlanan aralıkta` };
}

export function classifyTemperature(r: Reading, s: DeviceSettings, active: Level = "normal"): Classification {
  return classifyBand(
    "Sıcaklık",
    "°C",
    1,
    r.temperatureC,
    r.sensorStatus.temperature === "error" || r.sensorStatus.temperature === "disconnected",
    {
      min: s.temperatureMin,
      max: s.temperatureMax,
      critMin: s.temperatureCriticalMin,
      critMax: s.temperatureCriticalMax,
      hyst: s.temperatureHysteresis,
    },
    active,
  );
}

export function classifyPh(r: Reading, s: DeviceSettings, active: Level = "normal"): Classification {
  return classifyBand(
    "pH",
    "",
    2,
    r.ph,
    r.sensorStatus.ph === "error" || r.sensorStatus.ph === "disconnected",
    { min: s.phMin, max: s.phMax, critMin: s.phCriticalMin, critMax: s.phCriticalMax, hyst: s.phHysteresis },
    active,
  );
}

export const SUDDEN_WINDOW_MS = 5 * 60 * 1000;

/**
 * TDS: evrensel sabit eşik yerine tesis başlangıç değerine göre yüzde değişim
 * ve kısa sürede ani değişim izlenir. TDS tek başına kirlilik teşhisi değildir.
 */
export function classifyTds(
  r: Reading,
  s: DeviceSettings,
  active: Level = "normal",
  window: ReadonlyArray<{ t: number; v: number }> = [],
): Classification {
  const v = r.tdsPpm;
  if (v === null || r.sensorStatus.tds === "error" || r.sensorStatus.tds === "disconnected") {
    return {
      level: "sensor_error",
      direction: null,
      value: null,
      lower: null,
      upper: null,
      message: "TDS sensöründen geçerli değer alınamıyor",
    };
  }
  const h = isValueLevel(active) ? s.tdsHysteresisPercent : 0;
  const hc = active === "critical" ? s.tdsHysteresisPercent : 0;

  let result: Classification = {
    level: "normal",
    direction: null,
    value: v,
    lower: null,
    upper: null,
    message: "TDS başlangıç değerine yakın",
  };

  if (s.tdsBaseline !== null) {
    const b = s.tdsBaseline;
    const pct = ((v - b) / b) * 100;
    const abs = Math.abs(pct);
    const lower = b * (1 - s.tdsChangeWarningPercent / 100);
    const upper = b * (1 + s.tdsChangeWarningPercent / 100);
    const sign = pct >= 0 ? "+" : "−";
    if (abs >= s.tdsChangeCriticalPercent - hc) {
      result = {
        level: "critical",
        direction: "change",
        value: v,
        lower: b * (1 - s.tdsChangeCriticalPercent / 100),
        upper: b * (1 + s.tdsChangeCriticalPercent / 100),
        message: `TDS başlangıç değerinden ${sign}%${formatNumber(abs, 0)} saptı (${formatNumber(v, 0)} ppm, başlangıç ${formatNumber(b, 0)} ppm)`,
      };
    } else if (abs >= s.tdsChangeWarningPercent - h) {
      result = {
        level: "caution",
        direction: "change",
        value: v,
        lower,
        upper,
        message: `TDS başlangıç değerinden ${sign}%${formatNumber(abs, 0)} saptı (${formatNumber(v, 0)} ppm, başlangıç ${formatNumber(b, 0)} ppm)`,
      };
    } else {
      result = {
        level: "normal",
        direction: null,
        value: v,
        lower,
        upper,
        message: `TDS başlangıç değerinin ±%${s.tdsChangeWarningPercent} bandında`,
      };
    }
  }

  if (result.level === "normal") {
    const ref = window.find((p) => r.t - p.t <= SUDDEN_WINDOW_MS && p.t < r.t);
    if (ref && ref.v > 0) {
      const pct = ((v - ref.v) / ref.v) * 100;
      if (Math.abs(pct) >= s.tdsSuddenChangePercent - h) {
        result = {
          level: "caution",
          direction: "sudden",
          value: v,
          lower: result.lower,
          upper: result.upper,
          message: `TDS 5 dakika içinde ${pct >= 0 ? "+" : "−"}%${formatNumber(Math.abs(pct), 0)} ani değişim gösterdi (${formatNumber(ref.v, 0)} → ${formatNumber(v, 0)} ppm)`,
        };
      }
    }
  }
  return result;
}

// ─────────────────────────────── Durum makinesi ───────────────────────────────

export interface ParamTrack {
  /** Aktif alarm seviyesi ("normal" = aktif alarm yok) */
  level: Level;
  alertStartedAt: number | null;
  /** Alarm boyunca ulaşılan en yüksek seviye */
  peak: Severity | null;
  pendingKey: string | null;
  pendingSince: number | null;
  last: Classification | null;
}

export interface AlarmEngineState {
  params: Record<PrimaryParameter, ParamTrack>;
  tdsWindow: { t: number; v: number }[];
  lastT: number | null;
}

export type AlarmEvent =
  | {
      type: "start";
      parameter: PrimaryParameter;
      severity: Severity;
      at: number;
      value: number | null;
      lower: number | null;
      upper: number | null;
      message: string;
    }
  | {
      type: "update";
      parameter: PrimaryParameter;
      severity: Severity;
      at: number;
      value: number | null;
      lower: number | null;
      upper: number | null;
      message: string;
    }
  | { type: "end"; parameter: PrimaryParameter; at: number };

const emptyTrack = (): ParamTrack => ({
  level: "normal",
  alertStartedAt: null,
  peak: null,
  pendingKey: null,
  pendingSince: null,
  last: null,
});

export function createAlarmState(): AlarmEngineState {
  return { params: { temperature: emptyTrack(), ph: emptyTrack(), tds: emptyTrack() }, tdsWindow: [], lastT: null };
}

const SEVERITY_RANK: Record<Level, number> = { normal: 0, sensor_error: 1, caution: 2, critical: 3 };

function pendingKeyFor(active: Level, candidate: Level): string {
  // Normal durumdayken Dikkat↔Kritik arasında gidip gelmek ihlalin süresini sıfırlamamalı
  if (active === "normal" && isValueLevel(candidate)) return "value";
  return candidate;
}

/**
 * Tek bir ölçümle alarm durumunu ilerletir (saf fonksiyon; durum kopyalanır).
 * - İhlal `alarmPersistSeconds` süre devam etmeden alarm başlamaz.
 * - Değer `alarmClearSeconds` boyunca normal kalmadan alarm kapanmaz.
 * - Çıkışta histerezis uygulanır.
 */
export function stepAlarm(
  prev: AlarmEngineState,
  r: Reading,
  s: DeviceSettings,
): { state: AlarmEngineState; events: AlarmEvent[]; classifications: Record<PrimaryParameter, Classification> } {
  const state: AlarmEngineState = {
    params: {
      temperature: { ...prev.params.temperature },
      ph: { ...prev.params.ph },
      tds: { ...prev.params.tds },
    },
    tdsWindow: prev.tdsWindow.filter((p) => r.t - p.t <= SUDDEN_WINDOW_MS && p.t < r.t),
    lastT: r.t,
  };
  const events: AlarmEvent[] = [];

  // Uzun bir veri boşluğundan sonra bekleyen ihlal kanıtı bayatlamıştır
  const gap = prev.lastT !== null && r.t - prev.lastT > s.offlineAfterSeconds * 1000;
  if (gap) {
    for (const k of Object.keys(state.params) as PrimaryParameter[]) {
      state.params[k].pendingKey = null;
      state.params[k].pendingSince = null;
    }
    state.tdsWindow = [];
  }

  const classifications = {
    temperature: classifyTemperature(r, s, state.params.temperature.level),
    ph: classifyPh(r, s, state.params.ph.level),
    tds: classifyTds(r, s, state.params.tds.level, state.tdsWindow),
  };

  for (const p of ["temperature", "ph", "tds"] as const) {
    const tr = state.params[p];
    const c = classifications[p];
    tr.last = c;
    if (c.level === tr.level) {
      tr.pendingKey = null;
      tr.pendingSince = null;
      continue;
    }
    const key = pendingKeyFor(tr.level, c.level);
    if (tr.pendingKey !== key) {
      tr.pendingKey = key;
      tr.pendingSince = r.t;
    }
    const required = (c.level === "normal" ? s.alarmClearSeconds : s.alarmPersistSeconds) * 1000;
    if (tr.pendingSince === null || r.t - tr.pendingSince < required) continue;

    const at = r.t;
    if (tr.level === "normal") {
      const sev = c.level as Severity;
      events.push({
        type: "start",
        parameter: p,
        severity: sev,
        at: tr.pendingSince,
        value: c.value,
        lower: c.lower,
        upper: c.upper,
        message: c.message,
      });
      tr.alertStartedAt = tr.pendingSince;
      tr.peak = sev;
    } else if (c.level === "normal") {
      events.push({ type: "end", parameter: p, at });
      tr.alertStartedAt = null;
      tr.peak = null;
    } else if ((tr.level === "sensor_error") !== (c.level === "sensor_error")) {
      // Sensör hatası ile değer ihlali farklı alarm türleridir: biri biter, diğeri başlar
      const sev = c.level as Severity;
      events.push({ type: "end", parameter: p, at });
      events.push({ type: "start", parameter: p, severity: sev, at, value: c.value, lower: c.lower, upper: c.upper, message: c.message });
      tr.alertStartedAt = at;
      tr.peak = sev;
    } else {
      const sev = c.level as Severity;
      events.push({ type: "update", parameter: p, severity: sev, at, value: c.value, lower: c.lower, upper: c.upper, message: c.message });
      if (tr.peak === null || SEVERITY_RANK[sev] > SEVERITY_RANK[tr.peak]) tr.peak = sev;
    }
    tr.level = c.level;
    tr.pendingKey = null;
    tr.pendingSince = null;
  }

  if (r.tdsPpm !== null) state.tdsWindow.push({ t: r.t, v: r.tdsPpm });
  return { state, events, classifications };
}

// ─────────────────────────────── Alarm kayıtları ───────────────────────────────

export interface AlertRecord {
  id: string;
  deviceId: string;
  parameter: AlarmParameter;
  severity: Severity | "offline";
  measuredValue: number | null;
  lowerThreshold: number | null;
  upperThreshold: number | null;
  startedAt: number;
  endedAt: number | null;
  acknowledgedAt: number | null;
  message: string;
}

/**
 * Ölçümleri sırayla alarm motorundan geçirip alarm kayıtlarını biriktirir.
 * Uzun geçmişler parça parça (ana iş parçacığını kilitlemeden) işlenebilir.
 */
export class AlarmRecorder {
  private state = createAlarmState();
  private open = new Map<PrimaryParameter, AlertRecord>();
  readonly records: AlertRecord[] = [];
  constructor(
    private settings: DeviceSettings,
    private deviceId: string,
  ) {}

  push(r: Reading): void {
    const res = stepAlarm(this.state, r, this.settings);
    this.state = res.state;
    for (const e of res.events) {
      if (e.type === "start") {
        const rec: AlertRecord = {
          id: `${this.deviceId}-${e.parameter}-${e.at}`,
          deviceId: this.deviceId,
          parameter: e.parameter,
          severity: e.severity,
          measuredValue: e.value,
          lowerThreshold: e.lower,
          upperThreshold: e.upper,
          startedAt: e.at,
          endedAt: null,
          acknowledgedAt: null,
          message: e.message,
        };
        this.open.set(e.parameter, rec);
        this.records.push(rec);
      } else if (e.type === "update") {
        const rec = this.open.get(e.parameter);
        if (rec) {
          if (SEVERITY_RANK[e.severity] > SEVERITY_RANK[rec.severity as Severity]) {
            rec.severity = e.severity;
            rec.message = e.message;
            rec.lowerThreshold = e.lower;
            rec.upperThreshold = e.upper;
          }
          rec.measuredValue = e.value;
        }
      } else {
        const rec = this.open.get(e.parameter);
        if (rec) rec.endedAt = e.at;
        this.open.delete(e.parameter);
      }
    }
  }
}

/**
 * Bir ölçüm dizisi üzerinde alarm motorunu baştan sona çalıştırır ve alarm kayıtlarını üretir.
 * Demo modunda ve testlerde kullanılır; sunucu aynı motoru adım adım işletir.
 */
export function replayAlarms(readings: readonly Reading[], s: DeviceSettings, deviceId: string): AlertRecord[] {
  const rec = new AlarmRecorder(s, deviceId);
  for (const r of readings) rec.push(r);
  return rec.records;
}

/** Bağlantı alarmı: çevrimdışı olunca başlar, veri gelince biter. */
export function connectionAlarmTransition(
  active: boolean,
  lastSeenAt: number | null,
  now: number,
  s: Pick<DeviceSettings, "offlineAfterSeconds">,
): "start" | "end" | null {
  if (lastSeenAt === null) return null;
  const offline = now - lastSeenAt > s.offlineAfterSeconds * 1000;
  if (offline && !active) return "start";
  if (!offline && active) return "end";
  return null;
}
