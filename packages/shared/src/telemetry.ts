import { z } from "zod";

/**
 * ESP32 → sunucu veri sözleşmesi.
 * MQTT topic: bap/trout/{deviceId}/telemetry
 * HTTP:       POST /api/v1/telemetry  (X-Device-Key başlığı ile)
 */

export const PARAMETERS = ["temperature", "ph", "tds", "ec"] as const;
export type Parameter = (typeof PARAMETERS)[number];

export const SENSOR_STATES = ["ok", "error", "disconnected", "calibrating"] as const;
export type SensorState = (typeof SENSOR_STATES)[number];

/** Fiziksel olarak anlamlı sınırlar. Bunların dışı “sensör/iletim hatası” kabul edilir ve reddedilir. */
export const PHYSICAL_LIMITS = {
  temperatureC: { min: -5, max: 45 },
  ph: { min: 0, max: 14 },
  tdsPpm: { min: 0, max: 5000 },
  ecUsCm: { min: 0, max: 10000 },
  rssi: { min: -127, max: 0 },
  batteryV: { min: 0, max: 30 },
} as const;

export const DEVICE_ID_PATTERN = /^[A-Za-z0-9_-]{3,40}$/;

/** Gelecekte bu kadar ileride zaman damgası gelirse reddedilir (cihaz saati bozuk). */
export const MAX_FUTURE_SKEW_MS = 5 * 60 * 1000;
/** Bu kadar eski veri reddedilir (çevrimdışı tamponlama için 7 gün tolerans). */
export const MAX_PAST_AGE_MS = 7 * 24 * 60 * 60 * 1000;

const finiteInRange = (min: number, max: number) =>
  z
    .number({ error: "sayı olmalı" })
    .refine((v) => Number.isFinite(v), "sonlu bir sayı olmalı (NaN/Infinity kabul edilmez)")
    .refine((v) => v >= min && v <= max, `fiziksel aralık dışında (${min}…${max})`);

const nullableMeasure = (min: number, max: number) => finiteInRange(min, max).nullable();

const isoUtc = z
  .string()
  .max(40)
  .refine(
    (s) => /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,6})?(Z|[+-]\d{2}:\d{2})$/.test(s),
    "ISO-8601 biçiminde ve saat dilimi (Z) içermeli",
  )
  .refine((s) => !Number.isNaN(Date.parse(s)), "geçerli bir tarih değil");

export const sensorStatusSchema = z
  .object({
    temperature: z.enum(SENSOR_STATES).optional(),
    ph: z.enum(SENSOR_STATES).optional(),
    tds: z.enum(SENSOR_STATES).optional(),
    ec: z.enum(SENSOR_STATES).optional(),
  })
  .strict();

export const telemetryInputSchema = z
  .object({
    deviceId: z.string().regex(DEVICE_ID_PATTERN, "deviceId 3-40 karakter, harf/rakam/-/_"),
    timestamp: isoUtc,
    temperatureC: nullableMeasure(PHYSICAL_LIMITS.temperatureC.min, PHYSICAL_LIMITS.temperatureC.max),
    ph: nullableMeasure(PHYSICAL_LIMITS.ph.min, PHYSICAL_LIMITS.ph.max),
    tdsPpm: nullableMeasure(PHYSICAL_LIMITS.tdsPpm.min, PHYSICAL_LIMITS.tdsPpm.max),
    ecUsCm: nullableMeasure(PHYSICAL_LIMITS.ecUsCm.min, PHYSICAL_LIMITS.ecUsCm.max).optional(),
    rssi: nullableMeasure(PHYSICAL_LIMITS.rssi.min, PHYSICAL_LIMITS.rssi.max).optional(),
    batteryV: nullableMeasure(PHYSICAL_LIMITS.batteryV.min, PHYSICAL_LIMITS.batteryV.max).optional(),
    sequence: z
      .number()
      .int()
      .min(0)
      .max(2 ** 31 - 1)
      .nullable()
      .optional(),
    firmwareVersion: z.string().max(32).optional(),
    sensorStatus: sensorStatusSchema.optional(),
  })
  .strict();

export type TelemetryInput = z.infer<typeof telemetryInputSchema>;

/** Sunucu ve arayüzde kullanılan normalize edilmiş ölçüm. */
export interface Reading {
  deviceId: string;
  /** UTC epoch ms */
  t: number;
  temperatureC: number | null;
  ph: number | null;
  tdsPpm: number | null;
  ecUsCm: number | null;
  rssi: number | null;
  batteryV: number | null;
  sequence: number | null;
  sensorStatus: Record<Parameter, SensorState | null>;
}

export type ValidationResult = { ok: true; reading: Reading; input: TelemetryInput } | { ok: false; errors: string[] };

/**
 * Ham payload'ı doğrular ve normalize eder.
 * Geçersiz, eksik, NaN veya fiziksel olarak anlamsız değerler reddedilir.
 */
export function validateTelemetry(raw: unknown, now: number = Date.now()): ValidationResult {
  const parsed = telemetryInputSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      errors: parsed.error.issues.map((i) => `${i.path.join(".") || "payload"}: ${i.message}`),
    };
  }
  const input = parsed.data;
  const t = Date.parse(input.timestamp);
  if (t - now > MAX_FUTURE_SKEW_MS) {
    return { ok: false, errors: ["timestamp: gelecekte (cihaz saati/NTP kontrol edilmeli)"] };
  }
  if (now - t > MAX_PAST_AGE_MS) {
    return { ok: false, errors: ["timestamp: 7 günden eski"] };
  }
  if (input.temperatureC === null && input.ph === null && input.tdsPpm === null) {
    return { ok: false, errors: ["payload: en az bir ölçüm (sıcaklık, pH veya TDS) gerekli"] };
  }

  const status = (p: Parameter, value: number | null | undefined): SensorState | null => {
    const reported = input.sensorStatus?.[p];
    if (value === undefined) return reported ?? null;
    if (value === null) return reported && reported !== "ok" ? reported : "error";
    return reported ?? "ok";
  };

  return {
    ok: true,
    input,
    reading: {
      deviceId: input.deviceId,
      t,
      temperatureC: input.temperatureC,
      ph: input.ph,
      tdsPpm: input.tdsPpm,
      ecUsCm: input.ecUsCm ?? null,
      rssi: input.rssi ?? null,
      batteryV: input.batteryV ?? null,
      sequence: input.sequence ?? null,
      sensorStatus: {
        temperature: status("temperature", input.temperatureC),
        ph: status("ph", input.ph),
        tds: status("tds", input.tdsPpm),
        ec: status("ec", input.ecUsCm),
      },
    },
  };
}

export function readingValue(r: Reading, p: Parameter): number | null {
  switch (p) {
    case "temperature":
      return r.temperatureC;
    case "ph":
      return r.ph;
    case "tds":
      return r.tdsPpm;
    case "ec":
      return r.ecUsCm;
  }
}

export function mqttTopicFor(deviceId: string): string {
  return `bap/trout/${deviceId}/telemetry`;
}

/** "bap/trout/TRT-KM-001/telemetry" → "TRT-KM-001" (eşleşmezse null) */
export function deviceIdFromTopic(topic: string): string | null {
  const m = /^bap\/trout\/([A-Za-z0-9_-]{3,40})\/telemetry$/.exec(topic);
  return m?.[1] ?? null;
}
