import { bigint, bigserial, doublePrecision, integer, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

/** Drizzle şeması — tablolar `migrations.ts` ile oluşturulur. */

const tsz = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });

export const devices = pgTable("devices", {
  id: uuid("id").primaryKey().defaultRandom(),
  deviceCode: text("device_code").notNull().unique(),
  name: text("name").notNull(),
  location: text("location"),
  firmwareVersion: text("firmware_version"),
  lastSeenAt: tsz("last_seen_at"),
  status: text("status").notNull().default("unknown"),
  createdAt: tsz("created_at").notNull().defaultNow(),
  updatedAt: tsz("updated_at").notNull().defaultNow(),
});

export const telemetry = pgTable("telemetry", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  deviceId: uuid("device_id").notNull(),
  timestamp: tsz("ts").notNull(),
  temperatureC: doublePrecision("temperature_c"),
  ph: doublePrecision("ph"),
  tdsPpm: doublePrecision("tds_ppm"),
  ecUsCm: doublePrecision("ec_us_cm"),
  rssi: integer("rssi"),
  batteryV: doublePrecision("battery_v"),
  sequence: bigint("sequence", { mode: "number" }),
  sensorStatus: jsonb("sensor_status"),
  source: text("source").notNull(),
  rawPayload: jsonb("raw_payload").notNull(),
  createdAt: tsz("created_at").notNull().defaultNow(),
});

export const alerts = pgTable("alerts", {
  id: uuid("id").primaryKey().defaultRandom(),
  deviceId: uuid("device_id").notNull(),
  parameter: text("parameter").notNull(),
  severity: text("severity").notNull(),
  measuredValue: doublePrecision("measured_value"),
  lowerThreshold: doublePrecision("lower_threshold"),
  upperThreshold: doublePrecision("upper_threshold"),
  startedAt: tsz("started_at").notNull(),
  endedAt: tsz("ended_at"),
  acknowledgedAt: tsz("acknowledged_at"),
  message: text("message").notNull(),
  createdAt: tsz("created_at").notNull().defaultNow(),
  updatedAt: tsz("updated_at").notNull().defaultNow(),
});

export const calibrations = pgTable("calibrations", {
  id: uuid("id").primaryKey().defaultRandom(),
  deviceId: uuid("device_id").notNull(),
  sensorType: text("sensor_type").notNull(),
  performedAt: tsz("performed_at").notNull(),
  referenceValue: doublePrecision("reference_value"),
  rawValue: doublePrecision("raw_value"),
  coefficientData: jsonb("coefficient_data"),
  notes: text("notes"),
  createdAt: tsz("created_at").notNull().defaultNow(),
});

export const settings = pgTable("settings", {
  deviceId: uuid("device_id").primaryKey(),
  temperatureMin: doublePrecision("temperature_min").notNull(),
  temperatureMax: doublePrecision("temperature_max").notNull(),
  temperatureCriticalMin: doublePrecision("temperature_critical_min").notNull(),
  temperatureCriticalMax: doublePrecision("temperature_critical_max").notNull(),
  temperatureHysteresis: doublePrecision("temperature_hysteresis").notNull(),
  phMin: doublePrecision("ph_min").notNull(),
  phMax: doublePrecision("ph_max").notNull(),
  phCriticalMin: doublePrecision("ph_critical_min").notNull(),
  phCriticalMax: doublePrecision("ph_critical_max").notNull(),
  phHysteresis: doublePrecision("ph_hysteresis").notNull(),
  tdsBaseline: doublePrecision("tds_baseline"),
  tdsChangeWarningPercent: doublePrecision("tds_change_warning_percent").notNull(),
  tdsChangeCriticalPercent: doublePrecision("tds_change_critical_percent").notNull(),
  tdsSuddenChangePercent: doublePrecision("tds_sudden_change_percent").notNull(),
  tdsHysteresisPercent: doublePrecision("tds_hysteresis_percent").notNull(),
  staleAfterSeconds: integer("stale_after_seconds").notNull(),
  offlineAfterSeconds: integer("offline_after_seconds").notNull(),
  alarmPersistSeconds: integer("alarm_persist_seconds").notNull(),
  alarmClearSeconds: integer("alarm_clear_seconds").notNull(),
  updatedAt: tsz("updated_at").notNull().defaultNow(),
});

export const rejectedPayloads = pgTable("rejected_payloads", {
  id: bigserial("id", { mode: "number" }).primaryKey(),
  receivedAt: tsz("received_at").notNull().defaultNow(),
  source: text("source").notNull(),
  deviceHint: text("device_hint"),
  reason: text("reason").notNull(),
  payload: text("payload"),
});

export const schema = { devices, telemetry, alerts, calibrations, settings, rejectedPayloads };
