"use client";

import {
  type AlarmEngineState,
  type AlertRecord,
  type Classification,
  type DeviceSettings,
  type PrimaryParameter,
  type Reading,
  DEFAULT_SETTINGS,
  DEMO_DEVICE_ID,
  DEMO_INTERVAL_MS,
  DEMO_SETTINGS,
  AlarmRecorder,
  createAlarmState,
  demoReading,
  demoSeries,
  replayAlarms,
  stepAlarm,
} from "@bap/shared";
import { API_ENABLED, api, type CalibrationInfo, type DeviceInfo } from "./api";
import { safeStorage } from "./storage";

export type Mode = "auto" | "real" | "demo";
export type Source = "demo" | "real";
export type ApiStatus = "unknown" | "ok" | "unreachable" | "disabled";

export interface StoreState {
  ready: boolean;
  mode: Mode;
  source: Source | null;
  api: ApiStatus;
  devices: DeviceInfo[];
  deviceId: string | null;
  /** Son 2 saatin ölçümleri (sınırlı tampon) */
  readings: Reading[];
  latest: Reading | null;
  previous: Reading | null;
  lastSeenAt: number | null;
  settings: DeviceSettings;
  alerts: AlertRecord[];
  classifications: Partial<Record<PrimaryParameter, Classification>>;
  calibrations: CalibrationInfo[];
  /** Demo: bağlantı kesintisi simülasyonu */
  demoOutage: boolean;
  /** Canlı akış (SSE) bağlı mı */
  streamConnected: boolean;
  error: string | null;
}

const BUFFER_MS = 2 * 60 * 60 * 1000;
const DEMO_ALERT_HISTORY_MS = 24 * 60 * 60 * 1000;

const initialState: StoreState = {
  ready: false,
  mode: "auto",
  source: null,
  api: API_ENABLED ? "unknown" : "disabled",
  devices: [],
  deviceId: null,
  readings: [],
  latest: null,
  previous: null,
  lastSeenAt: null,
  settings: DEFAULT_SETTINGS,
  alerts: [],
  classifications: {},
  calibrations: [],
  demoOutage: false,
  streamConnected: false,
  error: null,
};

type Listener = () => void;

class TelemetryStore {
  private state: StoreState = initialState;
  private listeners = new Set<Listener>();
  private engine: AlarmEngineState = createAlarmState();
  private demoTimer: ReturnType<typeof setInterval> | null = null;
  private probeTimer: ReturnType<typeof setInterval> | null = null;
  private es: EventSource | null = null;
  private started = false;

  getState = () => this.state;
  getServerState = () => initialState;

  subscribe = (l: Listener) => {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  };

  private set(patch: Partial<StoreState>) {
    this.state = { ...this.state, ...patch };
    for (const l of this.listeners) l();
  }

  // ───────────── Yaşam döngüsü ─────────────

  start() {
    if (this.started || typeof window === "undefined") return;
    this.started = true;
    const saved = safeStorage.get("bap.mode");
    const mode: Mode = saved === "real" || saved === "demo" || saved === "auto" ? saved : "auto";
    this.set({ mode });
    void this.resolveSource();
    // Otomatik modda: demo gösterilirken gerçek cihaz bağlanırsa 20 sn içinde geçiş yapılır
    this.probeTimer = setInterval(() => {
      if (this.state.mode === "auto" && this.state.source === "demo") void this.resolveSource(true);
    }, 20_000);
  }

  setMode(mode: Mode) {
    safeStorage.set("bap.mode", mode);
    this.set({ mode });
    void this.resolveSource();
  }

  /** Hangi veri kaynağının kullanılacağını belirler. */
  private async resolveSource(quiet = false) {
    const { mode } = this.state;
    if (mode === "demo" || !API_ENABLED) {
      if (this.state.source !== "demo") this.startDemo();
      if (!API_ENABLED) this.set({ api: "disabled" });
      return;
    }
    try {
      await api.health();
      const { devices } = await api.devices();
      const real = devices.filter((d) => d.lastSeenAt !== null);
      this.set({ api: "ok", devices });
      if (mode === "real" || real.length > 0) {
        const saved = safeStorage.get("bap.device");
        const pick = devices.find((d) => d.deviceCode === saved) ?? real[0] ?? devices[0] ?? null;
        await this.startReal(pick?.deviceCode ?? null);
      } else if (this.state.source !== "demo") {
        this.startDemo();
      }
    } catch {
      this.set({ api: "unreachable" });
      if (mode === "real") {
        this.stopDemo();
        this.set({ source: "real", ready: true, error: "Sunucuya ulaşılamadı. Gerçek veri gösterilemiyor." });
      } else if (this.state.source !== "demo") {
        this.startDemo();
      } else if (!quiet) {
        this.set({ error: null });
      }
    }
  }

  // ───────────── Demo modu ─────────────

  private startDemo() {
    this.closeStream();
    this.stopDemo();
    const now = Date.now();
    const settings = { ...DEMO_SETTINGS, ...this.demoSettingsOverride() };
    // İlk boyama için yalnızca son 2 saat hesaplanır; 24 saatlik alarm geçmişi boşta hesaplanır
    const buffer = demoSeries(now - BUFFER_MS, now);
    this.engine = createAlarmState();
    let cls: StoreState["classifications"] = {};
    for (const r of buffer) {
      const res = stepAlarm(this.engine, r, settings);
      this.engine = res.state;
      cls = res.classifications;
    }
    const latest = buffer.at(-1) ?? null;
    this.set({
      ready: true,
      source: "demo",
      deviceId: DEMO_DEVICE_ID,
      devices: [
        {
          deviceCode: DEMO_DEVICE_ID,
          name: "Demo havuzu (simülasyon)",
          location: "Sanal veri",
          firmwareVersion: "demo",
          lastSeenAt: latest?.t ?? null,
          status: "demo",
        },
      ],
      readings: buffer,
      latest,
      previous: buffer.at(-2) ?? null,
      lastSeenAt: latest?.t ?? null,
      settings,
      alerts: replayAlarms(buffer, settings, DEMO_DEVICE_ID).reverse(),
      classifications: cls,
      calibrations: [
        {
          id: "demo-ph",
          sensorType: "ph",
          performedAt: now - 9 * 86400000,
          referenceValue: 7.0,
          rawValue: 1.512,
          notes: "Demo: pH 4.00 ve 7.00 tampon çözeltileriyle iki nokta",
        },
        {
          id: "demo-tds",
          sensorType: "tds",
          performedAt: now - 9 * 86400000,
          referenceValue: 707,
          rawValue: 1.38,
          notes: "Demo: 707 ppm (1413 µS/cm) referans çözelti",
        },
      ],
      error: null,
      demoOutage: false,
    });
    this.demoTimer = setInterval(() => this.demoTick(), 1000);
    this.whenIdle(() => this.recomputeDemoAlerts());
  }

  private whenIdle(fn: () => void) {
    const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number };
    if (w.requestIdleCallback) w.requestIdleCallback(fn, { timeout: 3000 });
    else setTimeout(fn, 600);
  }

  private replayToken = 0;
  /**
   * 24 saatlik demo alarm geçmişi (deterministik üreticiden; hiçbir yere yazılmaz).
   * 30 dakikalık dilimler halinde işlenir; ana iş parçacığı uzun süre kilitlenmez.
   */
  private recomputeDemoAlerts() {
    if (this.state.source !== "demo") return;
    const token = ++this.replayToken;
    const end = this.state.latest?.t ?? Date.now();
    const settings = this.state.settings;
    const rec = new AlarmRecorder(settings, DEMO_DEVICE_ID);
    const SLICE = 30 * 60_000;
    let from = end - DEMO_ALERT_HISTORY_MS;
    const step = () => {
      if (token !== this.replayToken || this.state.source !== "demo") return;
      const to = Math.min(end, from + SLICE);
      for (const r of demoSeries(from, to)) if (r.t < to || to === end) rec.push(r);
      from = to;
      if (from < end) {
        setTimeout(step, 0);
        return;
      }
      // Canlı akışta açılmış alarmlarla tutarlılık: aynı kimlikler korunur, onaylar taşınır
      const acked = new Map(this.state.alerts.filter((a) => a.acknowledgedAt).map((a) => [a.id, a.acknowledgedAt]));
      const live = this.state.alerts.filter((a) => a.startedAt > end);
      const history = [...rec.records].reverse().map((a) => (acked.has(a.id) ? { ...a, acknowledgedAt: acked.get(a.id)! } : a));
      this.set({ alerts: [...live, ...history.filter((h) => !live.some((l) => l.id === h.id))] });
    };
    step();
  }

  private demoSettingsOverride(): Partial<DeviceSettings> {
    try {
      const raw = safeStorage.get("bap.demoSettings");
      return raw ? (JSON.parse(raw) as Partial<DeviceSettings>) : {};
    } catch {
      return {};
    }
  }

  private demoTick() {
    if (this.state.demoOutage) return;
    const now = Date.now();
    const r = demoReading(now);
    if (!r || (this.state.latest && r.t <= this.state.latest.t)) return;
    this.ingest(r, true);
  }

  private stopDemo() {
    if (this.demoTimer) clearInterval(this.demoTimer);
    this.demoTimer = null;
  }

  setDemoOutage(on: boolean) {
    if (this.state.source !== "demo") return;
    this.set({ demoOutage: on });
    if (!on) {
      // Kesinti bitince aradaki boşluk korunur; yalnızca yeni veri eklenir
      this.demoTick();
    }
  }

  /** Demo modunda eşikler yerel olarak (tarayıcıda) saklanır, sunucuya yazılmaz. */
  saveDemoSettings(s: DeviceSettings) {
    safeStorage.set("bap.demoSettings", JSON.stringify(s));
    this.set({ settings: s });
    this.engine = createAlarmState();
    let cls: StoreState["classifications"] = {};
    for (const r of this.state.readings) {
      const res = stepAlarm(this.engine, r, s);
      this.engine = res.state;
      cls = res.classifications;
    }
    this.set({ classifications: cls });
    this.recomputeDemoAlerts();
  }

  // ───────────── Gerçek veri ─────────────

  private async startReal(deviceCode: string | null) {
    this.stopDemo();
    this.closeStream();
    if (!deviceCode) {
      this.set({
        ready: true,
        source: "real",
        deviceId: null,
        readings: [],
        latest: null,
        previous: null,
        lastSeenAt: null,
        alerts: [],
        error: null,
      });
      this.openStream(null);
      return;
    }
    try {
      const [recent, settingsRes, alertsRes, cal] = await Promise.all([
        api.recent(deviceCode, 120),
        api.settings(deviceCode),
        api.alerts({ device: deviceCode, limit: 200 }),
        api.calibrations(deviceCode).catch(() => ({ calibrations: [] })),
      ]);
      const settings = settingsRes.settings;
      this.engine = createAlarmState();
      let cls: StoreState["classifications"] = {};
      for (const r of recent.readings) {
        const res = stepAlarm(this.engine, r, settings);
        this.engine = res.state;
        cls = res.classifications;
      }
      const latest = recent.readings.at(-1) ?? null;
      const dev = this.state.devices.find((d) => d.deviceCode === deviceCode);
      this.set({
        ready: true,
        source: "real",
        deviceId: deviceCode,
        readings: recent.readings,
        latest,
        previous: recent.readings.at(-2) ?? null,
        lastSeenAt: latest?.t ?? dev?.lastSeenAt ?? null,
        settings,
        alerts: alertsRes.alerts,
        classifications: cls,
        calibrations: cal.calibrations,
        error: null,
      });
      this.openStream(deviceCode);
    } catch (e) {
      this.set({ ready: true, source: "real", error: e instanceof Error ? e.message : "Veri alınamadı" });
    }
  }

  selectDevice(code: string) {
    safeStorage.set("bap.device", code);
    if (this.state.source === "real") void this.startReal(code);
  }

  private openStream(device: string | null) {
    if (typeof EventSource === "undefined") return;
    const es = new EventSource(api.streamUrl(device));
    this.es = es;
    es.onopen = () => this.set({ streamConnected: true });
    es.onerror = () => this.set({ streamConnected: false });
    es.addEventListener("telemetry", (ev) => {
      try {
        const r = JSON.parse((ev as MessageEvent<string>).data) as Reading;
        if (this.state.source === "demo") {
          // Gerçek veri geldi → otomatik modda demodan çık
          if (this.state.mode === "auto") void this.resolveSource();
          return;
        }
        if (!this.state.deviceId) {
          void this.resolveSource();
          return;
        }
        if (r.deviceId === this.state.deviceId) this.ingest(r, false);
      } catch {
        /* bozuk mesaj yok sayılır */
      }
    });
    es.addEventListener("alert", (ev) => {
      try {
        const a = JSON.parse((ev as MessageEvent<string>).data) as AlertRecord;
        if (this.state.source !== "real" || a.deviceId !== this.state.deviceId) return;
        const others = this.state.alerts.filter((x) => x.id !== a.id);
        this.set({ alerts: [a, ...others].sort((x, y) => y.startedAt - x.startedAt) });
      } catch {
        /* yok say */
      }
    });
    es.addEventListener("settings", (ev) => {
      try {
        const m = JSON.parse((ev as MessageEvent<string>).data) as { deviceId: string; settings: DeviceSettings };
        if (m.deviceId === this.state.deviceId && this.state.source === "real") this.set({ settings: m.settings });
      } catch {
        /* yok say */
      }
    });
  }

  private closeStream() {
    this.es?.close();
    this.es = null;
    if (this.state.streamConnected) this.set({ streamConnected: false });
  }

  /** Yeni ölçümü tampona ekler; yalnızca ilgili alanlar değişir. */
  private ingest(r: Reading, demo: boolean) {
    const s = this.state;
    if (s.latest && r.t <= s.latest.t) {
      // Sıra dışı/yinelenen veri: yalnızca tampona doğru yere eklenir
      if (s.readings.some((x) => x.t === r.t)) return;
    }
    const res = stepAlarm(this.engine, r, s.settings);
    this.engine = res.state;
    const cutoff = r.t - BUFFER_MS;
    const readings = [...s.readings.filter((x) => x.t >= cutoff), r].sort((a, b) => a.t - b.t);
    const patch: Partial<StoreState> = {
      readings,
      previous: s.latest,
      latest: r,
      lastSeenAt: Math.max(r.t, s.lastSeenAt ?? 0),
      classifications: res.classifications,
    };
    if (demo && res.events.length) {
      let alerts = [...s.alerts];
      for (const e of res.events) {
        if (e.type === "start") {
          alerts = [
            {
              id: `${DEMO_DEVICE_ID}-${e.parameter}-${e.at}`,
              deviceId: DEMO_DEVICE_ID,
              parameter: e.parameter,
              severity: e.severity,
              measuredValue: e.value,
              lowerThreshold: e.lower,
              upperThreshold: e.upper,
              startedAt: e.at,
              endedAt: null,
              acknowledgedAt: null,
              message: e.message,
            },
            ...alerts,
          ];
        } else if (e.type === "update") {
          alerts = alerts.map((a) =>
            a.parameter === e.parameter && a.endedAt === null
              ? { ...a, severity: e.severity, message: e.message, measuredValue: e.value }
              : a,
          );
        } else {
          alerts = alerts.map((a) => (a.parameter === e.parameter && a.endedAt === null ? { ...a, endedAt: e.at } : a));
        }
      }
      patch.alerts = alerts;
    }
    this.set(patch);
  }

  /** Alarm onayı. Demo modunda yalnızca tarayıcıda işaretlenir. */
  async acknowledge(id: string, token: string | null): Promise<void> {
    if (this.state.source === "demo") {
      this.set({ alerts: this.state.alerts.map((a) => (a.id === id ? { ...a, acknowledgedAt: Date.now() } : a)) });
      return;
    }
    if (!token) throw new Error("Yönetici anahtarı gerekli");
    const { alert } = await api.ackAlert(id, token);
    this.set({ alerts: this.state.alerts.map((a) => (a.id === id ? alert : a)) });
  }

  async saveSettings(s: DeviceSettings, token: string | null): Promise<void> {
    if (this.state.source === "demo") {
      this.saveDemoSettings(s);
      return;
    }
    if (!this.state.deviceId) throw new Error("Cihaz seçili değil");
    if (!token) throw new Error("Yönetici anahtarı gerekli");
    const res = await api.saveSettings(this.state.deviceId, s, token);
    this.set({ settings: res.settings });
  }
}

export const store = new TelemetryStore();
export { DEMO_INTERVAL_MS };
