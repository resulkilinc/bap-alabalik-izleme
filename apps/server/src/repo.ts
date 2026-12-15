import { and, desc, eq, gte, isNull, lte, sql, type SQL } from "drizzle-orm";
import {
  DEFAULT_SETTINGS,
  type AlertRecord,
  type DeviceSettings,
  type Parameter,
  type Reading,
  type SensorState,
  type SeriesPoint,
} from "@bap/shared";
import type { DbHandle } from "./db/client";
import { alerts, calibrations, devices, rejectedPayloads, settings, telemetry } from "./db/schema";

export interface DeviceRow {
  id: string;
  deviceCode: string;
  name: string;
  location: string | null;
  firmwareVersion: string | null;
  lastSeenAt: Date | null;
  status: string;
}

/** Parametre → sütun eşlemesi (beyaz liste; SQL'e kullanıcı girdisi gömülmez). */
const COLUMN: Record<Parameter, string> = {
  temperature: "temperature_c",
  ph: "ph",
  tds: "tds_ppm",
  ec: "ec_us_cm",
};

export function toAlertRecord(a: typeof alerts.$inferSelect, deviceCode: string): AlertRecord {
  return {
    id: a.id,
    deviceId: deviceCode,
    parameter: a.parameter as AlertRecord["parameter"],
    severity: a.severity as AlertRecord["severity"],
    measuredValue: a.measuredValue,
    lowerThreshold: a.lowerThreshold,
    upperThreshold: a.upperThreshold,
    startedAt: a.startedAt.getTime(),
    endedAt: a.endedAt?.getTime() ?? null,
    acknowledgedAt: a.acknowledgedAt?.getTime() ?? null,
    message: a.message,
  };
}

export class Repo {
  constructor(private h: DbHandle) {}
  get db() {
    return this.h.db;
  }

  // ───────── Cihazlar ─────────

  async listDevices(): Promise<DeviceRow[]> {
    return this.db.select().from(devices).orderBy(devices.deviceCode);
  }

  async getDevice(code: string): Promise<DeviceRow | null> {
    const rows = await this.db.select().from(devices).where(eq(devices.deviceCode, code)).limit(1);
    return rows[0] ?? null;
  }

  async ensureDevice(code: string, firmwareVersion?: string): Promise<DeviceRow> {
    const existing = await this.getDevice(code);
    if (existing) {
      if (firmwareVersion && firmwareVersion !== existing.firmwareVersion) {
        await this.db.update(devices).set({ firmwareVersion, updatedAt: new Date() }).where(eq(devices.id, existing.id));
        existing.firmwareVersion = firmwareVersion;
      }
      return existing;
    }
    const inserted = await this.db
      .insert(devices)
      .values({ deviceCode: code, name: code, firmwareVersion: firmwareVersion ?? null, status: "registered" })
      .onConflictDoNothing()
      .returning();
    return inserted[0] ?? (await this.getDevice(code))!;
  }

  async updateDevice(id: string, patch: { name?: string; location?: string | null }) {
    await this.db
      .update(devices)
      .set({ ...patch, updatedAt: new Date() })
      .where(eq(devices.id, id));
  }

  async touchDevice(id: string, lastSeenAt: Date, status: string) {
    await this.db
      .update(devices)
      .set({ lastSeenAt: sql`GREATEST(COALESCE(${devices.lastSeenAt}, ${lastSeenAt}), ${lastSeenAt})`, status, updatedAt: new Date() })
      .where(eq(devices.id, id));
  }

  async setDeviceStatus(id: string, status: string) {
    await this.db.update(devices).set({ status, updatedAt: new Date() }).where(eq(devices.id, id));
  }

  // ───────── Ayarlar ─────────

  async getSettings(deviceId: string): Promise<DeviceSettings> {
    const rows = await this.db.select().from(settings).where(eq(settings.deviceId, deviceId)).limit(1);
    const r = rows[0];
    if (!r) {
      await this.db
        .insert(settings)
        .values({ deviceId, ...DEFAULT_SETTINGS })
        .onConflictDoNothing();
      return { ...DEFAULT_SETTINGS };
    }
    const { deviceId: _d, updatedAt: _u, ...rest } = r;
    return rest;
  }

  async putSettings(deviceId: string, s: DeviceSettings): Promise<DeviceSettings> {
    await this.db
      .insert(settings)
      .values({ deviceId, ...s, updatedAt: new Date() })
      .onConflictDoUpdate({ target: settings.deviceId, set: { ...s, updatedAt: new Date() } });
    return s;
  }

  // ───────── Telemetri ─────────

  /**
   * Ölçümü yazar. Aynı cihaz + zaman damgası (benzersiz kısıt) ya da ±10 dk içinde
   * aynı sıra numarası tekrar gelirse yeni kayıt oluşturulmaz.
   */
  async insertTelemetry(deviceId: string, r: Reading, source: string, raw: unknown): Promise<boolean> {
    if (r.sequence !== null) {
      const dup = await this.h.query<{ n: number }>(
        `SELECT count(*)::int AS n FROM telemetry WHERE device_id = $1 AND sequence = $2 AND ts BETWEEN $3 AND $4`,
        [deviceId, r.sequence, new Date(r.t - 600_000).toISOString(), new Date(r.t + 600_000).toISOString()],
      );
      if ((dup[0]?.n ?? 0) > 0) return false;
    }
    const rows = await this.db
      .insert(telemetry)
      .values({
        deviceId,
        timestamp: new Date(r.t),
        temperatureC: r.temperatureC,
        ph: r.ph,
        tdsPpm: r.tdsPpm,
        ecUsCm: r.ecUsCm,
        rssi: r.rssi,
        batteryV: r.batteryV,
        sequence: r.sequence,
        sensorStatus: r.sensorStatus,
        source,
        rawPayload: raw,
      })
      .onConflictDoNothing()
      .returning({ id: telemetry.id });
    return rows.length > 0;
  }

  async recentReadings(
    deviceId: string,
    deviceCode: string,
    sinceMs: number,
    untilMs = Date.now() + 300_000,
    limit = 5000,
  ): Promise<Reading[]> {
    const rows = await this.db
      .select()
      .from(telemetry)
      .where(
        and(eq(telemetry.deviceId, deviceId), gte(telemetry.timestamp, new Date(sinceMs)), lte(telemetry.timestamp, new Date(untilMs))),
      )
      .orderBy(desc(telemetry.timestamp))
      .limit(limit);
    return rows.reverse().map((t) => ({
      deviceId: deviceCode,
      t: t.timestamp.getTime(),
      temperatureC: t.temperatureC,
      ph: t.ph,
      tdsPpm: t.tdsPpm,
      ecUsCm: t.ecUsCm,
      rssi: t.rssi,
      batteryV: t.batteryV,
      sequence: t.sequence,
      sensorStatus: (t.sensorStatus ?? { temperature: null, ph: null, tds: null, ec: null }) as Record<Parameter, SensorState | null>,
    }));
  }

  /** Veritabanında seyreltme (date_bin): uzun aralıklarda her nokta istemciye gönderilmez. */
  async seriesBuckets(deviceId: string, parameter: Parameter, from: number, to: number, bucketMs: number): Promise<SeriesPoint[]> {
    const col = COLUMN[parameter];
    const rows = await this.h.query<{ t: number; avg: number | null; min: number | null; max: number | null; n: number; err: number }>(
      `SELECT (extract(epoch FROM date_bin(($4::bigint || ' milliseconds')::interval, ts, timestamptz '1970-01-01 00:00:00+00')) * 1000)::float8 AS t,
              avg(${col})::float8 AS avg, min(${col})::float8 AS min, max(${col})::float8 AS max,
              count(${col})::int AS n, (count(*) - count(${col}))::int AS err
         FROM telemetry
        WHERE device_id = $1 AND ts >= $2 AND ts < $3
        GROUP BY 1 ORDER BY 1`,
      [deviceId, new Date(from).toISOString(), new Date(to).toISOString(), bucketMs],
    );
    // Boş kovaları null ile doldur (grafikte veri boşluğu olarak kırılır)
    const byT = new Map(rows.map((r) => [Number(r.t), r]));
    const out: SeriesPoint[] = [];
    for (let t = Math.floor(from / bucketMs) * bucketMs; t < to; t += bucketMs) {
      const r = byT.get(t);
      out.push(r ? { t, avg: r.avg, min: r.min, max: r.max, n: r.n, err: r.err } : { t, avg: null, min: null, max: null, n: 0, err: 0 });
    }
    return out;
  }

  async countRows(deviceId: string, from: number, to: number): Promise<number> {
    const r = await this.h.query<{ n: number }>(`SELECT count(*)::int AS n FROM telemetry WHERE device_id = $1 AND ts >= $2 AND ts < $3`, [
      deviceId,
      new Date(from).toISOString(),
      new Date(to).toISOString(),
    ]);
    return r[0]?.n ?? 0;
  }

  /** CSV için sayfalı okuma (zaman damgasına göre). */
  async *iterateRows(deviceId: string, from: number, to: number, pageSize = 5000) {
    let cursor = new Date(from);
    let first = true;
    for (;;) {
      const rows = await this.db
        .select()
        .from(telemetry)
        .where(
          and(
            eq(telemetry.deviceId, deviceId),
            first ? gte(telemetry.timestamp, cursor) : sql`${telemetry.timestamp} > ${cursor}`,
            sql`${telemetry.timestamp} < ${new Date(to)}`,
          ),
        )
        .orderBy(telemetry.timestamp)
        .limit(pageSize);
      if (!rows.length) return;
      yield rows;
      cursor = rows[rows.length - 1]!.timestamp;
      first = false;
      if (rows.length < pageSize) return;
    }
  }

  // ───────── Alarmlar ─────────

  async openAlerts(deviceId: string) {
    return this.db
      .select()
      .from(alerts)
      .where(and(eq(alerts.deviceId, deviceId), isNull(alerts.endedAt)));
  }

  async createAlert(v: typeof alerts.$inferInsert) {
    const rows = await this.db.insert(alerts).values(v).returning();
    return rows[0]!;
  }

  async updateAlert(id: string, patch: Partial<typeof alerts.$inferInsert>) {
    const rows = await this.db
      .update(alerts)
      .set({ ...patch, updatedAt: new Date() })
      .where(eq(alerts.id, id))
      .returning();
    return rows[0] ?? null;
  }

  async listAlerts(q: {
    deviceId?: string;
    from?: number;
    to?: number;
    parameter?: string;
    severity?: string;
    status?: "active" | "ended";
    limit: number;
  }) {
    const conds: SQL[] = [];
    if (q.deviceId) conds.push(eq(alerts.deviceId, q.deviceId));
    if (q.from !== undefined) conds.push(gte(alerts.startedAt, new Date(q.from)));
    if (q.to !== undefined) conds.push(lte(alerts.startedAt, new Date(q.to)));
    if (q.parameter) conds.push(eq(alerts.parameter, q.parameter));
    if (q.severity) conds.push(eq(alerts.severity, q.severity));
    if (q.status === "active") conds.push(isNull(alerts.endedAt));
    if (q.status === "ended") conds.push(sql`${alerts.endedAt} IS NOT NULL`);
    return this.db
      .select({ a: alerts, code: devices.deviceCode })
      .from(alerts)
      .innerJoin(devices, eq(devices.id, alerts.deviceId))
      .where(conds.length ? and(...conds) : undefined)
      .orderBy(desc(alerts.startedAt))
      .limit(q.limit);
  }

  async getAlert(id: string) {
    const rows = await this.db
      .select({ a: alerts, code: devices.deviceCode })
      .from(alerts)
      .innerJoin(devices, eq(devices.id, alerts.deviceId))
      .where(eq(alerts.id, id))
      .limit(1);
    return rows[0] ?? null;
  }

  // ───────── Kalibrasyon ─────────

  async listCalibrations(deviceId: string) {
    return this.db.select().from(calibrations).where(eq(calibrations.deviceId, deviceId)).orderBy(desc(calibrations.performedAt)).limit(50);
  }

  async addCalibration(v: typeof calibrations.$inferInsert) {
    const rows = await this.db.insert(calibrations).values(v).returning();
    return rows[0]!;
  }

  // ───────── Reddedilen veri ─────────

  async logRejected(source: string, deviceHint: string | null, reason: string, payload: string) {
    try {
      await this.db.insert(rejectedPayloads).values({ source, deviceHint, reason: reason.slice(0, 1000), payload: payload.slice(0, 4000) });
    } catch {
      /* günlük yazılamazsa ingest bozulmamalı */
    }
  }
}
