"use client";

import { useEffect, useState } from "react";
import { ALARM_PARAMETER_LABEL, SEVERITY_LABEL, THRESHOLD_DISCLAIMER, type AlertRecord } from "@bap/shared";
import { useNow, useStore } from "@/lib/hooks";
import { api } from "@/lib/api";
import { AlertRow } from "@/components/dashboard/Panels";
import { SourceBadge } from "@/components/status";

const RANGES = [
  { key: "24h", label: "24 saat", ms: 24 * 3600_000 },
  { key: "7d", label: "7 gün", ms: 7 * 86400_000 },
  { key: "30d", label: "30 gün", ms: 30 * 86400_000 },
] as const;

export function AlertsView() {
  const now = useNow(5000);
  const source = useStore((s) => s.source);
  const deviceId = useStore((s) => s.deviceId);
  const storeAlerts = useStore((s) => s.alerts);
  const [parameter, setParameter] = useState("");
  const [severity, setSeverity] = useState("");
  const [status, setStatus] = useState<"" | "active" | "ended">("");
  const [range, setRange] = useState<(typeof RANGES)[number]["key"]>("24h");
  const [remoteState, setRemote] = useState<{ key: string; alerts: AlertRecord[]; error: string | null } | null>(null);
  const rangeMs = RANGES.find((r) => r.key === range)!.ms;

  // Gerçek veride filtreler sunucuda uygulanır
  const key = `${deviceId}|${parameter}|${severity}|${status}|${rangeMs}|${storeAlerts.length}|${storeAlerts[0]?.id ?? ""}|${storeAlerts[0]?.endedAt ?? ""}`;
  useEffect(() => {
    if (source !== "real" || !deviceId) return;
    let cancelled = false;
    api
      .alerts({ device: deviceId, from: Date.now() - rangeMs, parameter, severity, status, limit: 500 })
      .then((res) => !cancelled && setRemote({ key, alerts: res.alerts, error: null }))
      .catch((e: unknown) => !cancelled && setRemote({ key, alerts: [], error: e instanceof Error ? e.message : "Alarmlar alınamadı" }));
    return () => {
      cancelled = true;
    };
  }, [source, deviceId, parameter, severity, status, rangeMs, key]);
  const remote = {
    alerts: remoteState?.alerts ?? [],
    error: remoteState?.error ?? null,
    loading: source === "real" && remoteState?.key !== key,
  };

  const list =
    source === "real"
      ? remote.alerts
      : storeAlerts.filter(
          (a) =>
            a.startedAt >= now - rangeMs &&
            (!parameter || a.parameter === parameter) &&
            (!severity || a.severity === severity) &&
            (!status || (status === "active" ? a.endedAt === null : a.endedAt !== null)),
        );

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-5 px-4 py-6 sm:px-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold">Alarm geçmişi</h1>
          <p className="mt-1 max-w-[64ch] text-mist">
            Alarm, eşik ihlali ayarlanan süre boyunca devam ettiğinde başlar ve değer belirli süre normal kaldığında kapanır. Tek ölçümlük
            sıçramalar alarm üretmez.
          </p>
        </div>
        <SourceBadge />
      </header>

      <section className="surface grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4" aria-label="Filtreler">
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-mist">Parametre</span>
          <select className="field" value={parameter} onChange={(e) => setParameter(e.target.value)} data-testid="filter-parameter">
            <option value="">Tümü</option>
            {(["temperature", "ph", "tds", "connection"] as const).map((p) => (
              <option key={p} value={p}>
                {ALARM_PARAMETER_LABEL[p]}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-mist">Seviye</span>
          <select className="field" value={severity} onChange={(e) => setSeverity(e.target.value)}>
            <option value="">Tümü</option>
            {(["caution", "critical", "sensor_error", "offline"] as const).map((s) => (
              <option key={s} value={s}>
                {SEVERITY_LABEL[s]}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm">
          <span className="text-mist">Durum</span>
          <select className="field" value={status} onChange={(e) => setStatus(e.target.value as typeof status)}>
            <option value="">Tümü</option>
            <option value="active">Süren</option>
            <option value="ended">Kapanan</option>
          </select>
        </label>
        <div className="flex flex-col gap-1 text-sm">
          <span className="text-mist" id="range-label">
            Zaman
          </span>
          <div className="segmented" role="group" aria-labelledby="range-label">
            {RANGES.map((r) => (
              <button key={r.key} type="button" aria-pressed={range === r.key} onClick={() => setRange(r.key)}>
                {r.label}
              </button>
            ))}
          </div>
        </div>
      </section>

      <section className="surface p-4 sm:p-5" aria-label="Alarm listesi" aria-busy={remote.loading}>
        {remote.error && source === "real" ? (
          <p role="alert" className="text-sm text-crit">
            {remote.error}. Sunucu bağlantısını kontrol edin.
          </p>
        ) : list.length === 0 ? (
          <p className="py-10 text-center text-mist" data-testid="alerts-empty">
            Seçilen filtrelerle eşleşen alarm yok.
          </p>
        ) : (
          <ul className="divide-y divide-line" data-testid="alerts-list">
            {list.map((a) => (
              <AlertRow key={a.id} a={a} now={now} />
            ))}
          </ul>
        )}
        {source === "demo" && (
          <p className="mt-3 border-t border-line pt-3 text-xs text-mist">
            Demo alarmları simülasyon senaryosundan üretilir; onaylar yalnızca bu tarayıcıda tutulur.
          </p>
        )}
      </section>
      <p className="text-sm text-mist">{THRESHOLD_DISCLAIMER}</p>
    </div>
  );
}
