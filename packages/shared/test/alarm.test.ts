import { describe, expect, it } from "vitest";
import {
  DEFAULT_SETTINGS,
  buildRiskSummary,
  classifyPh,
  classifyTemperature,
  classifyTds,
  computeTrend,
  connectionAlarmTransition,
  createAlarmState,
  deviceSettingsSchema,
  replayAlarms,
  stepAlarm,
  type DeviceSettings,
  type Reading,
} from "../src";

const S: DeviceSettings = { ...DEFAULT_SETTINGS, tdsBaseline: 200, alarmPersistSeconds: 60, alarmClearSeconds: 60 };
const T0 = Date.parse("2026-12-15T10:00:00Z");

function r(sec: number, temperatureC: number | null, ph: number | null = 7.2, tdsPpm: number | null = 200): Reading {
  return {
    deviceId: "T",
    t: T0 + sec * 1000,
    temperatureC,
    ph,
    tdsPpm,
    ecUsCm: null,
    rssi: null,
    batteryV: null,
    sequence: sec,
    sensorStatus: {
      temperature: temperatureC === null ? "error" : "ok",
      ph: ph === null ? "error" : "ok",
      tds: tdsPpm === null ? "error" : "ok",
      ec: null,
    },
  };
}

/** Her 5 sn'de bir ölçüm; `f(saniye)` sıcaklık değerini verir. */
function series(
  seconds: number,
  f: (s: number) => number | null,
  other?: Partial<{ ph: (s: number) => number | null; tds: (s: number) => number | null }>,
): Reading[] {
  const out: Reading[] = [];
  for (let s = 0; s <= seconds; s += 5) out.push(r(s, f(s), other?.ph ? other.ph(s) : 7.2, other?.tds ? other.tds(s) : 200));
  return out;
}

describe("sınıflandırma", () => {
  it("sıcaklık: normal / dikkat / kritik", () => {
    expect(classifyTemperature(r(0, 14), S).level).toBe("normal");
    expect(classifyTemperature(r(0, 17.5), S).level).toBe("caution");
    expect(classifyTemperature(r(0, 8.5), S).level).toBe("caution");
    expect(classifyTemperature(r(0, 20.5), S).level).toBe("critical");
    expect(classifyTemperature(r(0, 5), S).level).toBe("critical");
    expect(classifyTemperature(r(0, null), S).level).toBe("sensor_error");
  });
  it("sıcaklık: histerezis yalnızca alarm aktifken uygulanır", () => {
    expect(classifyTemperature(r(0, 16.9), S, "normal").level).toBe("normal");
    expect(classifyTemperature(r(0, 16.9), S, "caution").level).toBe("caution"); // 17 - 0.3 = 16.7'nin üzerinde
    expect(classifyTemperature(r(0, 16.6), S, "caution").level).toBe("normal");
  });
  it("pH sınırları", () => {
    expect(classifyPh(r(0, 14, 7.0), S).level).toBe("normal");
    expect(classifyPh(r(0, 14, 8.2), S).level).toBe("caution");
    expect(classifyPh(r(0, 14, 5.8), S).level).toBe("critical");
  });
  it("TDS: başlangıca göre yüzde değişim", () => {
    expect(classifyTds(r(0, 14, 7, 210), S).level).toBe("normal"); // +%5
    expect(classifyTds(r(0, 14, 7, 235), S).level).toBe("caution"); // +%17.5
    expect(classifyTds(r(0, 14, 7, 165), S).level).toBe("caution"); // −%17.5
    expect(classifyTds(r(0, 14, 7, 270), S).level).toBe("critical"); // +%35
  });
  it("TDS: başlangıç yoksa sabit eşik uygulanmaz, yalnızca ani değişim", () => {
    const noBase = { ...S, tdsBaseline: null };
    expect(classifyTds(r(0, 14, 7, 900), noBase).level).toBe("normal");
    const c = classifyTds(r(120, 14, 7, 240), noBase, "normal", [{ t: T0, v: 200 }]);
    expect(c.level).toBe("caution");
    expect(c.direction).toBe("sudden");
  });
});

describe("alarm motoru", () => {
  it("tek ölçümlük sıçrama alarm üretmez", () => {
    const rs = series(600, (s) => (s === 300 ? 25 : 14));
    expect(replayAlarms(rs, S, "T")).toHaveLength(0);
  });

  it("süre şartı dolmadan alarm başlamaz (55 sn ihlal)", () => {
    const rs = series(600, (s) => (s >= 300 && s < 355 ? 18 : 14));
    expect(replayAlarms(rs, S, "T")).toHaveLength(0);
  });

  it("devam eden ihlalde alarm başlar; başlangıç zamanı ihlalin başladığı andır", () => {
    const rs = series(900, (s) => (s >= 300 && s < 600 ? 18 : 14));
    const alerts = replayAlarms(rs, S, "T");
    expect(alerts).toHaveLength(1);
    const a = alerts[0]!;
    expect(a.parameter).toBe("temperature");
    expect(a.severity).toBe("caution");
    expect(a.startedAt).toBe(T0 + 300_000);
    // 600'de normale döner, 60 sn normal kaldıktan sonra kapanır
    expect(a.endedAt).toBe(T0 + 660_000);
    expect(a.upperThreshold).toBe(17);
  });

  it("dikkatten kritiğe yükselir, tek kayıtta en yüksek seviye tutulur", () => {
    const rs = series(1200, (s) => (s < 200 ? 14 : s < 500 ? 18 : s < 800 ? 21 : 14));
    const alerts = replayAlarms(rs, S, "T");
    expect(alerts).toHaveLength(1);
    expect(alerts[0]!.severity).toBe("critical");
  });

  it("histerezis: eşik çevresinde salınım alarmı açıp kapatmaz", () => {
    // 17.0 eşiği etrafında 16.85 ↔ 17.15 salınımı: alarm bir kez başlar ve 16.7 altına inmedikçe kapanmaz
    const rs = series(1800, (s) => (s < 100 ? 14 : s < 1500 ? (Math.floor(s / 5) % 2 ? 17.15 : 16.85) : 14));
    const startsWhileOscillating = replayAlarms(
      rs.filter((x) => x.t < T0 + 1500_000),
      S,
      "T",
    );
    expect(startsWhileOscillating.length).toBeLessThanOrEqual(1);
  });

  it("Dikkat↔Kritik arasında gidip gelmek ihlal süresini sıfırlamaz", () => {
    const rs = series(400, (s) => (s < 100 ? 14 : Math.floor(s / 5) % 2 ? 20.5 : 18));
    const alerts = replayAlarms(rs, S, "T");
    expect(alerts.length).toBe(1);
    expect(alerts[0]!.startedAt).toBe(T0 + 100_000);
  });

  it("sensör hatası ayrı alarm türüdür", () => {
    const rs = series(600, (s) => (s >= 200 ? null : 14));
    const alerts = replayAlarms(rs, S, "T");
    expect(alerts).toHaveLength(1);
    expect(alerts[0]!.severity).toBe("sensor_error");
  });

  it("uzun veri boşluğu bekleyen ihlali sıfırlar", () => {
    let st = createAlarmState();
    st = stepAlarm(st, r(0, 18), S).state;
    // 10 dk boşluk sonra tek ihlal ölçümü: alarm hemen başlamamalı
    const res = stepAlarm(st, r(600, 18), S);
    expect(res.events).toHaveLength(0);
  });

  it("stepAlarm önceki durumu değiştirmez (saf fonksiyon)", () => {
    const st = createAlarmState();
    const snapshot = JSON.stringify(st);
    stepAlarm(st, r(0, 25), S);
    expect(JSON.stringify(st)).toBe(snapshot);
  });

  it("bağlantı alarmı geçişleri", () => {
    const now = T0 + 1_000_000;
    expect(connectionAlarmTransition(false, now - 200_000, now, S)).toBe("start");
    expect(connectionAlarmTransition(true, now - 200_000, now, S)).toBeNull();
    expect(connectionAlarmTransition(true, now - 5_000, now, S)).toBe("end");
    expect(connectionAlarmTransition(false, null, now, S)).toBeNull();
  });
});

describe("risk özeti", () => {
  it("şeffaf gerekçe: parametre, süre, yön", () => {
    const rs = series(900, (s) => 14 + (s / 900) * 5); // 14 → 19 yükselen
    const alerts = replayAlarms(rs, S, "T");
    const now = rs.at(-1)!.t;
    const sum = buildRiskSummary({
      activeAlerts: alerts.filter((a) => !a.endedAt),
      latest: rs.at(-1)!,
      recent: rs,
      classifications: {},
      lastSeenAt: now,
      now,
      settings: S,
    });
    expect(sum.overall).toBe("caution");
    const item = sum.items.find((i) => i.parameter === "temperature")!;
    expect(item.trend).toBe("rising");
    expect(item.outsideForSec).toBeGreaterThan(60);
  });
  it("bağlantı yoksa genel durum çevrimdışı olur, son değer gerekçede belirtilir", () => {
    const sum = buildRiskSummary({
      activeAlerts: [],
      latest: null,
      recent: [],
      classifications: {},
      lastSeenAt: T0,
      now: T0 + 300_000,
      settings: S,
    });
    expect(sum.overall).toBe("offline");
    expect(sum.items[0]!.parameter).toBe("connection");
  });
  it("hiç veri yoksa bilinmiyor", () => {
    const sum = buildRiskSummary({
      activeAlerts: [],
      latest: null,
      recent: [],
      classifications: {},
      lastSeenAt: null,
      now: T0,
      settings: S,
    });
    expect(sum.overall).toBe("unknown");
  });
  it("trend: sabit seri", () => {
    const rs = series(600, () => 14);
    expect(computeTrend(rs, "temperature", rs.at(-1)!.t)).toBe("stable");
  });
});

describe("ayar doğrulama", () => {
  it("varsayılanlar geçerlidir", () => {
    expect(deviceSettingsSchema.safeParse(DEFAULT_SETTINGS).success).toBe(true);
  });
  it("tutarsız sınırları reddeder", () => {
    expect(deviceSettingsSchema.safeParse({ ...DEFAULT_SETTINGS, temperatureMin: 18 }).success).toBe(false);
    expect(deviceSettingsSchema.safeParse({ ...DEFAULT_SETTINGS, offlineAfterSeconds: 10 }).success).toBe(false);
    expect(deviceSettingsSchema.safeParse({ ...DEFAULT_SETTINGS, extra: 1 }).success).toBe(false);
  });
});
