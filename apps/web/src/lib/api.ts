import type { AlertRecord, DeviceSettings, Reading, SeriesPoint, Parameter } from "@bap/shared";

/** Herkese açık API adresi. Gizli bilgi içermez; cihaz anahtarları yalnızca sunucudadır. */
export const API_URL = (process.env.NEXT_PUBLIC_API_URL ?? "").replace(/\/$/, "");
export const API_ENABLED = API_URL.length > 0;

export interface DeviceInfo {
  deviceCode: string;
  name: string;
  location: string | null;
  firmwareVersion: string | null;
  lastSeenAt: number | null;
  status: string;
}

export interface CalibrationInfo {
  id: string;
  sensorType: string;
  performedAt: number;
  referenceValue: number | null;
  rawValue: number | null;
  notes: string | null;
}

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

async function request<T>(path: string, init?: RequestInit & { timeoutMs?: number }): Promise<T> {
  if (!API_ENABLED) throw new ApiError("API adresi tanımlı değil", 0);
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), init?.timeoutMs ?? 8000);
  try {
    const res = await fetch(`${API_URL}${path}`, {
      ...init,
      signal: ctrl.signal,
      headers: { Accept: "application/json", ...(init?.body ? { "Content-Type": "application/json" } : {}), ...init?.headers },
      cache: "no-store",
    });
    if (!res.ok) {
      let msg = `Sunucu ${res.status} döndürdü`;
      try {
        const j = (await res.json()) as { error?: string };
        if (j.error) msg = j.error;
      } catch {
        /* gövde JSON değil */
      }
      throw new ApiError(msg, res.status);
    }
    return (await res.json()) as T;
  } catch (e) {
    if (e instanceof ApiError) throw e;
    throw new ApiError("Sunucuya ulaşılamadı", 0);
  } finally {
    clearTimeout(timer);
  }
}

export const api = {
  health: () => request<{ ok: boolean; time: number; mqtt: string; db: string }>("/api/v1/health", { timeoutMs: 4000 }),
  devices: () => request<{ devices: DeviceInfo[] }>("/api/v1/devices"),
  recent: (device: string, minutes: number) =>
    request<{ readings: Reading[] }>(`/api/v1/devices/${encodeURIComponent(device)}/recent?minutes=${minutes}`),
  series: (device: string, parameter: Parameter, from: number, to: number, maxPoints = 1200) =>
    request<{ bucketMs: number; raw: boolean; points: SeriesPoint[]; gaps: [number, number][] }>(
      `/api/v1/telemetry/series?device=${encodeURIComponent(device)}&parameter=${parameter}&from=${from}&to=${to}&maxPoints=${maxPoints}`,
    ),
  alerts: (q: { device?: string; from?: number; to?: number; parameter?: string; severity?: string; status?: string; limit?: number }) => {
    const p = new URLSearchParams();
    for (const [k, v] of Object.entries(q)) if (v !== undefined && v !== "") p.set(k, String(v));
    return request<{ alerts: AlertRecord[] }>(`/api/v1/alerts?${p.toString()}`);
  },
  ackAlert: (id: string, token: string) =>
    request<{ alert: AlertRecord }>(`/api/v1/alerts/${encodeURIComponent(id)}/ack`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
      body: "{}",
    }),
  settings: (device: string) => request<{ settings: DeviceSettings }>(`/api/v1/settings/${encodeURIComponent(device)}`),
  saveSettings: (device: string, settings: DeviceSettings, token: string) =>
    request<{ settings: DeviceSettings }>(`/api/v1/settings/${encodeURIComponent(device)}`, {
      method: "PUT",
      headers: { Authorization: `Bearer ${token}` },
      body: JSON.stringify(settings),
    }),
  calibrations: (device: string) =>
    request<{ calibrations: CalibrationInfo[] }>(`/api/v1/calibrations?device=${encodeURIComponent(device)}`),
  csvUrl: (device: string, from: number, to: number) =>
    `${API_URL}/api/v1/telemetry.csv?device=${encodeURIComponent(device)}&from=${from}&to=${to}`,
  streamUrl: (device: string | null) => `${API_URL}/api/v1/stream${device ? `?device=${encodeURIComponent(device)}` : ""}`,
};
