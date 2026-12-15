import { EventEmitter } from "node:events";
import {
  connectionAlarmTransition,
  createAlarmState,
  getConnectionState,
  stepAlarm,
  validateTelemetry,
  type AlarmEngineState,
  type AlertRecord,
  type DeviceSettings,
  type PrimaryParameter,
  type Reading,
} from "@bap/shared";
import type { Repo, DeviceRow } from "./repo";
import { toAlertRecord } from "./repo";

export type IngestSource = "http" | "mqtt";

export type IngestResult =
  | { status: "stored"; reading: Reading }
  | { status: "duplicate" }
  | { status: "rejected"; errors: string[] }
  | { status: "unauthorized"; reason: string }
  | { status: "rate_limited" };

export interface BusEvents {
  telemetry: [Reading];
  alert: [AlertRecord];
  settings: [{ deviceId: string; settings: DeviceSettings }];
  device: [{ deviceId: string; status: string; lastSeenAt: number | null }];
}

/** Uygulama içi olay yolu: SSE istemcilerine yayın için. */
export class Bus extends EventEmitter<BusEvents> {
  constructor() {
    super();
    this.setMaxListeners(1000);
  }
}

interface DeviceRuntime {
  device: DeviceRow;
  settings: DeviceSettings;
  engine: AlarmEngineState;
  /** parametre → açık alarm kimliği */
  open: Map<string, string>;
  lastSeenAt: number | null;
  /** Hız sınırı: son 60 sn içindeki kabul zamanları */
  window: number[];
}

/** Hassas günlük alanlarını maskeler. */
export function maskPayload(raw: string): string {
  return raw.replace(/("(?:password|key|token|secret|deviceKey)"\s*:\s*")[^"]*"/gi, '$1***"').slice(0, 4000);
}

/**
 * Telemetri alma servisi: doğrulama → cihaz yetkisi → hız sınırı → yinelenen kayıt kontrolü →
 * veritabanı → alarm motoru → canlı yayın. HTTP ve MQTT aynı yolu kullanır.
 */
export class IngestService {
  private runtimes = new Map<string, DeviceRuntime>();
  private loading = new Map<string, Promise<DeviceRuntime>>();
  private chain = new Map<string, Promise<unknown>>();

  constructor(
    private repo: Repo,
    readonly bus: Bus,
    private opts: { allowedDevices: () => Set<string>; ratePerMin: number; log?: { warn: (o: object, m: string) => void } },
  ) {}

  /** Cihaz çalışma durumunu yükler; yeniden başlatmada alarm durumu veritabanından kurtarılır. */
  private async runtime(code: string, firmwareVersion?: string): Promise<DeviceRuntime> {
    const existing = this.runtimes.get(code);
    if (existing) return existing;
    const pending = this.loading.get(code);
    if (pending) return pending;
    const p = (async () => {
      const device = await this.repo.ensureDevice(code, firmwareVersion);
      const settings = await this.repo.getSettings(device.id);
      const recent = await this.repo.recentReadings(device.id, code, Date.now() - 2 * 3600_000);
      let engine = createAlarmState();
      for (const r of recent) engine = stepAlarm(engine, r, settings).state;
      // Açık alarmlar veritabanından alınır (yeniden başlatmada yinelenen alarm oluşmaz)
      const openRows = await this.repo.openAlerts(device.id);
      const open = new Map<string, string>();
      for (const p of ["temperature", "ph", "tds"] as const) {
        engine.params[p] = { ...engine.params[p], level: "normal", alertStartedAt: null, peak: null, pendingKey: null, pendingSince: null };
      }
      for (const a of openRows) {
        open.set(a.parameter, a.id);
        if (a.parameter in engine.params) {
          const p = a.parameter as PrimaryParameter;
          engine.params[p] = {
            ...engine.params[p],
            level: a.severity as "caution",
            alertStartedAt: a.startedAt.getTime(),
            peak: a.severity as "caution",
          };
        }
      }
      const rt: DeviceRuntime = { device, settings, engine, open, lastSeenAt: device.lastSeenAt?.getTime() ?? null, window: [] };
      this.runtimes.set(code, rt);
      return rt;
    })();
    this.loading.set(code, p);
    try {
      return await p;
    } finally {
      this.loading.delete(code);
    }
  }

  /** Aynı cihazın mesajları sırayla işlenir (yarış durumu ve çift alarm olmaz). */
  private serialize<T>(code: string, fn: () => Promise<T>): Promise<T> {
    const prev = this.chain.get(code) ?? Promise.resolve();
    const next = prev.then(fn, fn);
    this.chain.set(
      code,
      next.catch(() => undefined),
    );
    return next;
  }

  async ingest(
    raw: unknown,
    source: IngestSource,
    ctx: { authenticatedDeviceId?: string; topicDeviceId?: string; rawText?: string },
  ): Promise<IngestResult> {
    const v = validateTelemetry(raw);
    const hint =
      typeof raw === "object" && raw && "deviceId" in raw
        ? String((raw as { deviceId: unknown }).deviceId).slice(0, 40)
        : (ctx.topicDeviceId ?? null);
    const rawText = ctx.rawText ?? safeStringify(raw);
    if (!v.ok) {
      await this.repo.logRejected(source, hint, v.errors.join("; "), maskPayload(rawText));
      this.opts.log?.warn({ source, device: hint, errors: v.errors }, "Geçersiz telemetri reddedildi");
      return { status: "rejected", errors: v.errors };
    }
    const code = v.reading.deviceId;
    if (ctx.authenticatedDeviceId !== undefined && ctx.authenticatedDeviceId !== code) {
      await this.repo.logRejected(source, hint, "Cihaz anahtarı başka bir cihaza ait", maskPayload(rawText));
      return { status: "unauthorized", reason: "Cihaz anahtarı bu deviceId için geçerli değil" };
    }
    if (ctx.topicDeviceId !== undefined && ctx.topicDeviceId !== code) {
      await this.repo.logRejected(source, hint, "Topic ile deviceId uyuşmuyor", maskPayload(rawText));
      return { status: "unauthorized", reason: "MQTT topic'i ile payload deviceId uyuşmuyor" };
    }
    if (!this.opts.allowedDevices().has(code)) {
      await this.repo.logRejected(source, hint, "Kayıtlı olmayan cihaz", maskPayload(rawText));
      return { status: "unauthorized", reason: "Cihaz kayıtlı değil" };
    }

    return this.serialize(code, async () => {
      const rt = await this.runtime(code, v.input.firmwareVersion);
      const now = Date.now();
      rt.window = rt.window.filter((t) => now - t < 60_000);
      if (rt.window.length >= this.opts.ratePerMin) return { status: "rate_limited" } as const;
      rt.window.push(now);

      const stored = await this.repo.insertTelemetry(rt.device.id, v.reading, source, raw);
      if (!stored) return { status: "duplicate" } as const;

      const r = v.reading;
      const isNewest = rt.lastSeenAt === null || r.t > rt.lastSeenAt;
      if (isNewest) {
        rt.lastSeenAt = r.t;
        const status = getConnectionState(r.t, now, rt.settings);
        await this.repo.touchDevice(rt.device.id, new Date(r.t), status === "never" ? "offline" : status);
        // Bağlantı alarmı varsa kapanır
        await this.closeConnectionAlarm(rt, r.t);
        // Alarm motoru yalnızca zaman sırasındaki yeni ölçümlerle ilerler (geç gelen tampon veri yalnızca kaydedilir)
        const res = stepAlarm(rt.engine, r, rt.settings);
        rt.engine = res.state;
        for (const e of res.events) await this.applyAlarmEvent(rt, e);
      }
      this.bus.emit("telemetry", r);
      return { status: "stored", reading: r } as const;
    });
  }

  private async applyAlarmEvent(rt: DeviceRuntime, e: ReturnType<typeof stepAlarm>["events"][number]) {
    if (e.type === "start") {
      const row = await this.repo.createAlert({
        deviceId: rt.device.id,
        parameter: e.parameter,
        severity: e.severity,
        measuredValue: e.value,
        lowerThreshold: e.lower,
        upperThreshold: e.upper,
        startedAt: new Date(e.at),
        message: e.message,
      });
      rt.open.set(e.parameter, row.id);
      this.bus.emit("alert", toAlertRecord(row, rt.device.deviceCode));
    } else if (e.type === "update") {
      const id = rt.open.get(e.parameter);
      if (!id) return;
      const row = await this.repo.updateAlert(id, {
        severity: e.severity,
        measuredValue: e.value,
        lowerThreshold: e.lower,
        upperThreshold: e.upper,
        message: e.message,
      });
      if (row) this.bus.emit("alert", toAlertRecord(row, rt.device.deviceCode));
    } else {
      const id = rt.open.get(e.parameter);
      if (!id) return;
      rt.open.delete(e.parameter);
      const row = await this.repo.updateAlert(id, { endedAt: new Date(e.at) });
      if (row) this.bus.emit("alert", toAlertRecord(row, rt.device.deviceCode));
    }
  }

  private async closeConnectionAlarm(rt: DeviceRuntime, at: number) {
    const id = rt.open.get("connection");
    if (!id) return;
    rt.open.delete("connection");
    const row = await this.repo.updateAlert(id, { endedAt: new Date(at) });
    if (row) this.bus.emit("alert", toAlertRecord(row, rt.device.deviceCode));
  }

  /** Periyodik bağlantı denetimi: çevrimdışı olan cihaz için “Bağlantı kesildi” alarmı. */
  async checkConnections(now = Date.now()) {
    for (const d of await this.repo.listDevices()) {
      if (!d.lastSeenAt) continue;
      await this.serialize(d.deviceCode, async () => {
        const rt = await this.runtime(d.deviceCode);
        const state = getConnectionState(rt.lastSeenAt, now, rt.settings);
        if (state !== d.status && (state === "live" || state === "delayed" || state === "offline")) {
          await this.repo.setDeviceStatus(d.id, state);
          this.bus.emit("device", { deviceId: d.deviceCode, status: state, lastSeenAt: rt.lastSeenAt });
        }
        const tr = connectionAlarmTransition(rt.open.has("connection"), rt.lastSeenAt, now, rt.settings);
        if (tr === "start") {
          const row = await this.repo.createAlert({
            deviceId: rt.device.id,
            parameter: "connection",
            severity: "offline",
            startedAt: new Date(rt.lastSeenAt!),
            message: `Cihazdan ${rt.settings.offlineAfterSeconds} saniyeden uzun süredir veri alınamıyor`,
          });
          rt.open.set("connection", row.id);
          this.bus.emit("alert", toAlertRecord(row, rt.device.deviceCode));
        } else if (tr === "end") {
          await this.closeConnectionAlarm(rt, now);
        }
      });
    }
  }

  async settingsFor(code: string): Promise<{ device: DeviceRow; settings: DeviceSettings }> {
    const rt = await this.runtime(code);
    return { device: rt.device, settings: rt.settings };
  }

  /** Ayar değişince alarm motoru yeni eşiklerle devam eder ve istemcilere duyurulur. */
  async updateSettings(code: string, s: DeviceSettings): Promise<DeviceSettings> {
    return this.serialize(code, async () => {
      const rt = await this.runtime(code);
      await this.repo.putSettings(rt.device.id, s);
      rt.settings = s;
      this.bus.emit("settings", { deviceId: code, settings: s });
      return s;
    });
  }

  forget(code: string) {
    this.runtimes.delete(code);
  }
}

function safeStringify(v: unknown): string {
  try {
    return JSON.stringify(v) ?? String(v);
  } catch {
    return String(v);
  }
}
