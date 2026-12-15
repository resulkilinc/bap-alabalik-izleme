import { describe, expect, it } from "vitest";
import { deviceIdFromTopic, mqttTopicFor, validateTelemetry } from "../src";

const NOW = Date.parse("2026-12-15T16:30:30Z");
const valid = {
  deviceId: "TRT-KM-001",
  timestamp: "2026-12-15T16:30:00Z",
  temperatureC: 14.8,
  ph: 7.24,
  tdsPpm: 186,
  ecUsCm: 372,
  rssi: -61,
  batteryV: null,
  sequence: 12540,
  sensorStatus: { temperature: "ok", ph: "ok", tds: "ok", ec: "ok" },
};

describe("validateTelemetry", () => {
  it("örnek sözleşme payload'ını kabul eder ve normalize eder", () => {
    const r = validateTelemetry(valid, NOW);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.reading.t).toBe(Date.parse("2026-12-15T16:30:00Z"));
    expect(r.reading.sensorStatus.ph).toBe("ok");
    expect(r.reading.ecUsCm).toBe(372);
  });

  it("isteğe bağlı alanlar olmadan da kabul eder", () => {
    const r = validateTelemetry(
      { deviceId: "TRT-KM-001", timestamp: "2026-12-15T16:30:00.123Z", temperatureC: 12, ph: 7, tdsPpm: 150 },
      NOW,
    );
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.reading.sequence).toBeNull();
      expect(r.reading.sensorStatus.ec).toBeNull();
    }
  });

  it.each([
    ["NaN sıcaklık", { temperatureC: Number.NaN }],
    ["sonsuz pH", { ph: Number.POSITIVE_INFINITY }],
    ["pH 14'ten büyük", { ph: 15.2 }],
    ["negatif TDS", { tdsPpm: -3 }],
    ["sıcaklık 85 °C", { temperatureC: 85 }],
    ["metin değer", { tdsPpm: "186" }],
    ["saat dilimsiz zaman", { timestamp: "2026-12-15T16:30:00" }],
    ["geçersiz tarih", { timestamp: "2026-13-45T16:30:00Z" }],
    ["gelecekte zaman", { timestamp: "2026-12-15T17:00:00Z" }],
    ["8 gün önce", { timestamp: "2026-12-07T16:30:00Z" }],
    ["geçersiz deviceId", { deviceId: "a/b" }],
    ["bilinmeyen alan", { dissolvedOxygen: 9.1 }],
    ["negatif sequence", { sequence: -1 }],
    ["ondalıklı sequence", { sequence: 1.5 }],
  ])("reddeder: %s", (_name, patch) => {
    const r = validateTelemetry({ ...valid, ...patch }, NOW);
    expect(r.ok).toBe(false);
  });

  it("eksik zorunlu alanı reddeder", () => {
    const { ph: _ph, ...rest } = valid;
    expect(validateTelemetry(rest, NOW).ok).toBe(false);
  });

  it("JSON nesnesi olmayan girdiyi reddeder", () => {
    expect(validateTelemetry(null, NOW).ok).toBe(false);
    expect(validateTelemetry("x", NOW).ok).toBe(false);
    expect(validateTelemetry([], NOW).ok).toBe(false);
  });

  it("null sensör değerini sensör hatası olarak işaretler", () => {
    const r = validateTelemetry({ ...valid, ph: null, sensorStatus: { ph: "error" } }, NOW);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.reading.ph).toBeNull();
      expect(r.reading.sensorStatus.ph).toBe("error");
    }
  });

  it("tüm ölçümler null ise reddeder", () => {
    expect(validateTelemetry({ ...valid, temperatureC: null, ph: null, tdsPpm: null }, NOW).ok).toBe(false);
  });

  it("+03:00 ofsetli zamanı UTC'ye çevirir", () => {
    const r = validateTelemetry({ ...valid, timestamp: "2026-12-15T19:30:00+03:00" }, NOW);
    expect(r.ok && r.reading.t).toBe(Date.parse("2026-12-15T16:30:00Z"));
  });
});

describe("MQTT topic", () => {
  it("topic üretir ve çözer", () => {
    expect(mqttTopicFor("TRT-KM-001")).toBe("bap/trout/TRT-KM-001/telemetry");
    expect(deviceIdFromTopic("bap/trout/TRT-KM-001/telemetry")).toBe("TRT-KM-001");
    expect(deviceIdFromTopic("bap/trout/+/telemetry")).toBeNull();
    expect(deviceIdFromTopic("other/TRT/telemetry")).toBeNull();
  });
});
