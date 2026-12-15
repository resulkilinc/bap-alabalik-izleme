"use client";

import Link from "next/link";
import { useState } from "react";
import {
  ALARM_PARAMETER_LABEL,
  SEVERITY_LABEL,
  TIME_ZONE_LABEL,
  TREND_LABEL,
  formatDateTime,
  formatDuration,
  formatNumber,
  formatRelative,
  formatTime,
  type AlertRecord,
} from "@bap/shared";
import { Check, Unplug, PlugZap } from "lucide-react";
import { useConnection, useNow, useRiskSummary, useStore } from "@/lib/hooks";
import { store } from "@/lib/store";
import { sessionStore } from "@/lib/storage";
import { cn } from "@/lib/cn";
import { ConnectionPill, OverallBadge, STATUS_COLOR, SourceBadge, StatusIcon } from "@/components/status";
import { TrendGlyph } from "./SensorCard";
import { InfoTip } from "@/components/ui/InfoTip";

export function PanelTitle({ children, id, aside }: { children: React.ReactNode; id?: string; aside?: React.ReactNode }) {
  return (
    <div className="mb-3 flex items-center justify-between gap-3">
      <h2 id={id} className="text-lg font-semibold">
        {children}
      </h2>
      {aside}
    </div>
  );
}

/** Üst bölüm: cihaz, bağlantı, son veri, kaynak rozeti ve genel durum (şeffaf gerekçeleriyle). */
export function StatusHeader() {
  const now = useNow(1000);
  const summary = useRiskSummary(now);
  const device = useStore((s) => s.devices.find((d) => d.deviceCode === s.deviceId));
  const source = useStore((s) => s.source);
  const lastSeenAt = useStore((s) => s.lastSeenAt);
  const error = useStore((s) => s.error);
  const demoOutage = useStore((s) => s.demoOutage);
  const mode = useStore((s) => s.mode);
  const apiStatus = useStore((s) => s.api);

  return (
    <section aria-labelledby="status-title" className="surface overflow-hidden" data-testid="status-header" data-overall={summary.overall}>
      <div className="grid grid-cols-1 gap-4 p-4 sm:gap-5 sm:p-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <SourceBadge />
            <ConnectionPill showAge={false} />
          </div>
          <div>
            <h1 id="status-title" className="text-xl font-bold sm:text-3xl">
              {device?.name ?? (source === "real" ? "Cihaz bekleniyor" : "Yükleniyor")}
            </h1>
            <p className="mt-1 text-sm text-mist">
              {device ? `${device.deviceCode}${device.location ? `, ${device.location}` : ""}` : "—"}
            </p>
          </div>
          <p className="hidden text-sm text-mist sm:block">
            Son veri:{" "}
            {lastSeenAt ? (
              <>
                <span className="num text-glacier">{formatDateTime(lastSeenAt)}</span> {TIME_ZONE_LABEL} ({formatRelative(lastSeenAt, now)})
              </>
            ) : (
              "henüz yok"
            )}
          </p>
          {source === "demo" && (
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <button
                type="button"
                className="btn btn-ghost !min-h-9 !px-3 !text-sm"
                onClick={() => store.setDemoOutage(!demoOutage)}
                data-testid="demo-outage"
              >
                {demoOutage ? <PlugZap className="size-4" aria-hidden /> : <Unplug className="size-4" aria-hidden />}
                {demoOutage ? "Bağlantıyı geri getir" : "Bağlantı kesintisi simüle et"}
              </button>
              <span className="hidden text-mist sm:inline">
                {apiStatus === "disabled"
                  ? "API adresi tanımlı değil; yalnızca demo çalışır."
                  : apiStatus === "unreachable"
                    ? "Sunucuya ulaşılamadı; demo gösteriliyor."
                    : mode === "auto"
                      ? "Gerçek cihaz veri gönderince otomatik geçilir."
                      : "Demo modu seçili."}
              </span>
            </div>
          )}
          {error && (
            <p
              role="alert"
              className="rounded-lg border border-crit/50 bg-[color-mix(in_oklab,var(--c-crit)_10%,transparent)] p-3 text-sm text-glacier"
            >
              {error}
            </p>
          )}
        </div>

        <div className="rounded-xl border border-line bg-abyss/60 p-4" aria-live="polite">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center text-base font-semibold text-mist">
              Genel su durumu
              <InfoTip label="Genel durum nasıl hesaplanır?" align="start">
                Genel durum, aktif alarmlardan ve bağlantı durumundan kural tabanlı olarak hesaplanır. Teşhis değildir; puan veya yapay zekâ
                modeli kullanılmaz.
              </InfoTip>
            </h2>
            <OverallBadge status={summary.overall} size="lg" />
          </div>
          {summary.items.length === 0 ? (
            <p className="mt-3 text-sm text-mist">
              {summary.overall === "unknown" ? "Cihazdan veri bekleniyor." : "Tüm parametreler ayarlanan aralıkta. Aktif alarm yok."}
            </p>
          ) : (
            <ul className="mt-3 flex flex-col gap-2" data-testid="risk-items">
              {summary.items.map((i) => (
                <li key={`${i.parameter}-${i.severity}`} className="flex gap-2.5 text-sm">
                  <span style={{ color: STATUS_COLOR[i.severity] }} className="mt-0.5">
                    <StatusIcon status={i.severity} />
                  </span>
                  <span className="min-w-0">
                    <span className="font-semibold text-glacier">{i.label}: </span>
                    <span className="text-mist">{i.message}</span>
                    <span className="mt-0.5 flex flex-wrap gap-x-3 text-xs text-mist">
                      {i.outsideForSec !== null && (
                        <span>
                          {i.parameter === "connection" ? "Son veriden beri" : "Eşik dışında"}: {formatDuration(i.outsideForSec)}
                        </span>
                      )}
                      {i.trend !== "unknown" && (
                        <span className="inline-flex items-center gap-1">
                          <TrendGlyph trend={i.trend} className="size-3.5" /> Değer {TREND_LABEL[i.trend]}
                        </span>
                      )}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}

export function AlertRow({ a, now, compact = false }: { a: AlertRecord; now: number; compact?: boolean }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const color = STATUS_COLOR[a.severity];
  const active = a.endedAt === null;
  return (
    <li className="flex gap-3 py-3" data-testid="alert-row" data-active={active}>
      <span className="mt-0.5" style={{ color }}>
        <StatusIcon status={a.severity} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-sm">
          <span className="font-semibold" style={{ color }}>
            {SEVERITY_LABEL[a.severity]}
          </span>{" "}
          <span className="font-semibold text-glacier">{ALARM_PARAMETER_LABEL[a.parameter]}</span>
          {active ? <span className="ml-2 rounded-full border border-line px-1.5 text-xs text-glacier">sürüyor</span> : null}
        </p>
        <p className="text-sm text-mist">{a.message}</p>
        <p className="mt-0.5 text-xs text-mist">
          <span className="num">{compact ? formatTime(a.startedAt) : formatDateTime(a.startedAt)}</span> başladı,{" "}
          {active
            ? `${formatDuration((now - a.startedAt) / 1000)} sürüyor`
            : `${formatDuration(((a.endedAt ?? now) - a.startedAt) / 1000)} sürdü`}
          {a.acknowledgedAt ? `, ${formatTime(a.acknowledgedAt)} onaylandı` : ""}
        </p>
        {err && <p className="mt-1 text-xs text-crit">{err}</p>}
      </div>
      {!a.acknowledgedAt && (
        <button
          type="button"
          className="btn btn-ghost !min-h-9 self-start !px-3 !text-sm"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            setErr(null);
            try {
              await store.acknowledge(a.id, sessionStore.get("bap.adminToken"));
            } catch (e) {
              setErr(e instanceof Error ? `${e.message}. Ayarlar sayfasından yönetici anahtarını girin.` : "Onaylanamadı");
            } finally {
              setBusy(false);
            }
          }}
        >
          <Check className="size-4" aria-hidden />
          Onayla
        </button>
      )}
    </li>
  );
}

export function ActiveAlerts() {
  const now = useNow(5000);
  const alerts = useStore((s) => s.alerts);
  const active = alerts.filter((a) => a.endedAt === null);
  const recentEnded = alerts.filter((a) => a.endedAt !== null).slice(0, 3);
  return (
    <section aria-labelledby="active-alerts" className="surface p-4 sm:p-5">
      <PanelTitle
        id="active-alerts"
        aside={
          <Link href="/alerts" className="text-sm text-riffle underline-offset-4 hover:underline">
            Tüm alarmlar
          </Link>
        }
      >
        Aktif alarmlar
      </PanelTitle>
      {active.length === 0 ? (
        <p className="rounded-lg border border-dashed border-line p-4 text-sm text-mist">Şu anda aktif alarm yok.</p>
      ) : (
        <ul className="divide-y divide-line">
          {active.map((a) => (
            <AlertRow key={a.id} a={a} now={now} compact />
          ))}
        </ul>
      )}
      {recentEnded.length > 0 && (
        <>
          <h3 className="mt-4 text-sm font-semibold text-mist">Son kapanan</h3>
          <ul className="divide-y divide-line">
            {recentEnded.map((a) => (
              <AlertRow key={a.id} a={a} now={now} compact />
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

function rssiQuality(rssi: number | null): { label: string; bars: number } {
  if (rssi === null) return { label: "Bilinmiyor", bars: 0 };
  if (rssi >= -60) return { label: "Güçlü", bars: 4 };
  if (rssi >= -70) return { label: "İyi", bars: 3 };
  if (rssi >= -80) return { label: "Zayıf", bars: 2 };
  return { label: "Çok zayıf", bars: 1 };
}

export function DeviceHealth() {
  const now = useNow(1000);
  const connection = useConnection(now);
  const latest = useStore((s) => s.latest);
  const device = useStore((s) => s.devices.find((d) => d.deviceCode === s.deviceId));
  const stream = useStore((s) => s.streamConnected);
  const source = useStore((s) => s.source);
  const q = rssiQuality(latest?.rssi ?? null);
  return (
    <section aria-labelledby="device-health" className="surface p-4 sm:p-5">
      <PanelTitle id="device-health">Cihaz sağlığı</PanelTitle>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
        <dt className="text-mist">Bağlantı</dt>
        <dd className="text-right">
          <ConnectionPill className="justify-end" />
        </dd>
        <dt className="text-mist">Wi-Fi sinyali</dt>
        <dd className="flex items-center justify-end gap-2">
          <span className="num">{latest?.rssi != null ? `${latest.rssi} dBm` : "—"}</span>
          <span className="flex items-end gap-0.5" aria-label={`Sinyal: ${q.label}`} role="img">
            {[1, 2, 3, 4].map((b) => (
              <span
                key={b}
                className="w-1 rounded-sm"
                style={{ height: 4 + b * 3, background: b <= q.bars ? "var(--c-riffle)" : "var(--c-line)" }}
              />
            ))}
          </span>
          <span className="text-mist">{q.label}</span>
        </dd>
        <dt className="text-mist">Güç</dt>
        <dd className="text-right">{latest?.batteryV != null ? `${formatNumber(latest.batteryV, 2)} V` : "Şebeke/USB (pil ölçümü yok)"}</dd>
        <dt className="text-mist">Yazılım</dt>
        <dd className="text-right">{device?.firmwareVersion ?? "—"}</dd>
        <dt className="text-mist">Sıra no.</dt>
        <dd className="num text-right">{latest?.sequence ?? "—"}</dd>
        <dt className="text-mist">Canlı akış</dt>
        <dd className="text-right">
          {source === "demo" ? "Tarayıcı içi simülasyon" : stream ? "Bağlı (SSE)" : connection === "never" ? "—" : "Yeniden bağlanıyor"}
        </dd>
      </dl>
    </section>
  );
}

export function RecentTable() {
  const readings = useStore((s) => s.readings);
  const rows = readings.slice(-8).reverse();
  return (
    <section aria-labelledby="recent-readings" className="surface p-4 sm:p-5">
      <PanelTitle id="recent-readings">Son ölçümler</PanelTitle>
      {rows.length === 0 ? (
        <p className="text-sm text-mist">Henüz ölçüm yok.</p>
      ) : (
        <div className="-mx-1 overflow-x-auto">
          <table className="w-full min-w-[420px] text-sm">
            <caption className="sr-only">Son 8 ölçüm, saatler {TIME_ZONE_LABEL}</caption>
            <thead>
              <tr className="text-left text-mist">
                <th scope="col" className="px-1 py-1.5 font-normal">
                  Saat
                </th>
                <th scope="col" className="px-1 py-1.5 text-right font-normal">
                  °C
                </th>
                <th scope="col" className="px-1 py-1.5 text-right font-normal">
                  pH
                </th>
                <th scope="col" className="px-1 py-1.5 text-right font-normal">
                  TDS ppm
                </th>
                <th scope="col" className="px-1 py-1.5 text-right font-normal">
                  EC µS/cm
                </th>
              </tr>
            </thead>
            <tbody className="num">
              {rows.map((r) => (
                <tr key={r.t} className="border-t border-line">
                  <td className="px-1 py-1.5">{formatTime(r.t)}</td>
                  <td className="px-1 py-1.5 text-right">{formatNumber(r.temperatureC, 1)}</td>
                  <td className="px-1 py-1.5 text-right">{formatNumber(r.ph, 2)}</td>
                  <td className="px-1 py-1.5 text-right">{formatNumber(r.tdsPpm, 0)}</td>
                  <td className="px-1 py-1.5 text-right">{formatNumber(r.ecUsCm, 0)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

export function CalibrationPanel() {
  const now = useNow(60_000);
  const cals = useStore((s) => s.calibrations);
  return (
    <section aria-labelledby="calibration" className="surface p-4 sm:p-5">
      <PanelTitle id="calibration">Kalibrasyon</PanelTitle>
      {cals.length === 0 ? (
        <p className="text-sm text-mist">Kalibrasyon kaydı yok. pH ve TDS sensörlerinin referans çözeltilerle kalibre edilmesi önerilir.</p>
      ) : (
        <ul className="flex flex-col gap-3 text-sm">
          {cals.map((c) => {
            const days = (now - c.performedAt) / 86400000;
            return (
              <li key={c.id}>
                <p className="flex justify-between gap-2">
                  <span className="font-semibold">
                    {c.sensorType === "ph" ? "pH" : c.sensorType === "tds" ? "TDS" : c.sensorType.toUpperCase()}
                  </span>
                  <span className={cn(days > 30 ? "text-warn" : "text-mist")}>{formatRelative(c.performedAt, now)}</span>
                </p>
                {c.notes && <p className="text-mist">{c.notes}</p>}
                {days > 30 && <p className="text-xs text-warn">30 günden eski; yeniden kalibrasyon önerilir.</p>}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

/** Son 1 saatte beklenen/alınan ölçüm, boşluk ve sensör hatası sayıları. */
export function DataQuality() {
  const now = useNow(10_000);
  const readings = useStore((s) => s.readings);
  const from = now - 60 * 60 * 1000;
  const lastHour = readings.filter((r) => r.t >= from);
  let gaps = 0;
  let gapSec = 0;
  for (let i = 1; i < lastHour.length; i++) {
    const dt = lastHour[i]!.t - lastHour[i - 1]!.t;
    if (dt > 30_000) {
      gaps++;
      gapSec += dt / 1000;
    }
  }
  const errors = lastHour.filter((r) => r.temperatureC === null || r.ph === null || r.tdsPpm === null).length;
  const interval = lastHour.length > 2 ? (lastHour.at(-1)!.t - lastHour[0]!.t) / (lastHour.length - 1) / 1000 : null;
  const expected = interval ? Math.round(3600 / interval) : null;
  const completeness = expected ? Math.min(100, (lastHour.length / expected) * 100) : null;
  return (
    <section aria-labelledby="data-quality" className="surface p-4 sm:p-5">
      <PanelTitle id="data-quality">Veri kalitesi (son 1 saat)</PanelTitle>
      <dl className="grid grid-cols-2 gap-3 text-sm">
        <div>
          <dt className="text-mist">Alınan ölçüm</dt>
          <dd className="num text-xl font-semibold">{lastHour.length}</dd>
        </div>
        <div>
          <dt className="text-mist">Tamlık</dt>
          <dd className="num text-xl font-semibold">{completeness === null ? "—" : `%${formatNumber(completeness, 0)}`}</dd>
        </div>
        <div>
          <dt className="text-mist">Veri boşluğu</dt>
          <dd className="num text-xl font-semibold">
            {gaps}
            <span className="ml-1 text-sm font-normal text-mist">{gaps ? `(${formatDuration(gapSec)})` : ""}</span>
          </dd>
        </div>
        <div>
          <dt className="text-mist">Sensör hatalı ölçüm</dt>
          <dd className="num text-xl font-semibold" style={{ color: errors ? "var(--c-err)" : undefined }}>
            {errors}
          </dd>
        </div>
      </dl>
      <p className="mt-3 text-xs text-mist">
        Ölçüm aralığı: {interval ? `${formatNumber(interval, 0)} sn` : "—"}. Veri boşluğu (cihazdan veri gelmemesi) ile sensör hatası (veri
        gelip değerin geçersiz olması) ayrı sayılır.
      </p>
    </section>
  );
}
