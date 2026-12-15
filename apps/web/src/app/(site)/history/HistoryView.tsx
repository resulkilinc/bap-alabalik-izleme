"use client";

import { useMemo, useState } from "react";
import { Download } from "lucide-react";
import { PARAMETER_META, TIME_ZONE_LABEL, csvCell, demoSeries, demoSeriesSparse, formatDateTime, type Parameter } from "@bap/shared";
import { useStore, usePrefersReducedMotion, useMediaQuery, useMounted } from "@/lib/hooks";
import { useSeries } from "@/lib/useSeries";
import { api } from "@/lib/api";
import { EChart } from "@/components/charts/EChart";
import { buildSeriesOption, seriesSummary } from "@/components/charts/chartOption";
import { useThemeColors } from "@/components/charts/MainChart";
import { SourceBadge } from "@/components/status";

const PRESETS = [
  { key: "6h", label: "Son 6 saat", ms: 6 * 3600_000 },
  { key: "24h", label: "Son 24 saat", ms: 24 * 3600_000 },
  { key: "7d", label: "Son 7 gün", ms: 7 * 86400_000 },
  { key: "30d", label: "Son 30 gün", ms: 30 * 86400_000 },
] as const;

/** İstanbul sabit UTC+3'tür (2016'dan beri yaz saati uygulaması yok). */
const IST_OFFSET_MS = 3 * 3600_000;
function toLocalInput(t: number): string {
  return new Date(t + IST_OFFSET_MS).toISOString().slice(0, 16);
}
function fromLocalInput(s: string): number | null {
  const t = Date.parse(`${s}:00+03:00`);
  return Number.isNaN(t) ? null : t;
}

function minuteNow(): number {
  return Math.floor(Date.now() / 60_000) * 60_000;
}

export function HistoryView() {
  const [initialNow] = useState(minuteNow);
  const [from, setFrom] = useState(initialNow - 24 * 3600_000);
  const [to, setTo] = useState(initialNow);
  const [preset, setPreset] = useState<string | null>("24h");
  const [view, setView] = useState<"single" | "compare">("single");
  const [parameter, setParameter] = useState<Parameter>("temperature");
  const [rangeError, setRangeError] = useState<string | null>(null);
  const source = useStore((s) => s.source);
  const deviceId = useStore((s) => s.deviceId);
  const hasEc = useStore((s) => s.readings.some((r) => r.ecUsCm !== null));
  const params: Parameter[] = hasEc ? ["temperature", "ph", "tds", "ec"] : ["temperature", "ph", "tds"];
  const mounted = useMounted();

  const applyPreset = (key: string, ms: number) => {
    const now = minuteNow();
    setPreset(key);
    setFrom(now - ms);
    setTo(now);
    setRangeError(null);
  };

  const onCustom = (which: "from" | "to", value: string) => {
    const t = fromLocalInput(value);
    if (t === null) return;
    const nf = which === "from" ? t : from;
    const nt = which === "to" ? t : to;
    setPreset(null);
    if (nf >= nt) {
      setRangeError("Başlangıç, bitişten önce olmalı.");
      return;
    }
    if (nt - nf > 90 * 86400_000) {
      setRangeError("En fazla 90 günlük aralık seçilebilir.");
      return;
    }
    setRangeError(null);
    if (which === "from") setFrom(t);
    else setTo(t);
  };

  const downloadCsv = () => {
    if (source === "real" && deviceId) {
      window.location.href = api.csvUrl(deviceId, from, to);
      return;
    }
    // Demo: tarayıcıda üretilir; dosya adında “demo” yazar
    const rows = to - from <= 24 * 3600_000 ? demoSeries(from, to) : demoSeriesSparse(from, to, 60_000);
    const header = ["zaman_utc", "zaman_tsi", "sicaklik_c", "ph", "tds_ppm", "ec_us_cm", "rssi_dbm", "kaynak"];
    const lines = [header.join(",")];
    for (const r of rows) {
      lines.push(
        [new Date(r.t).toISOString(), formatDateTime(r.t), r.temperatureC, r.ph, r.tdsPpm, r.ecUsCm, r.rssi, "DEMO-SIMULASYON"]
          .map((v) => csvCell(v as string | number | null))
          .join(","),
      );
    }
    const blob = new Blob(["﻿" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `demo-olcumler-${toLocalInput(from).replace(/[:T]/g, "-")}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  if (!mounted)
    return (
      <div className="mx-auto flex max-w-[1440px] flex-col gap-5 px-4 py-6 sm:px-6" aria-busy="true">
        <h1 className="text-3xl font-bold">Geçmiş veriler</h1>
        <div className="skeleton h-32 w-full" />
        <div className="skeleton h-[420px] w-full" />
      </div>
    );

  return (
    <div className="mx-auto flex max-w-[1440px] flex-col gap-5 px-4 py-6 sm:px-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold">Geçmiş veriler</h1>
          <p className="mt-1 text-mist">
            Ham ölçümler saklanır; uzun aralıklarda grafik için ortalamaya indirgenir. Saatler {TIME_ZONE_LABEL}.
          </p>
        </div>
        <SourceBadge />
      </header>

      <section className="surface flex flex-col gap-4 p-4 sm:p-5" aria-label="Tarih aralığı ve görünüm">
        <div className="flex flex-wrap items-center gap-2">
          <div className="segmented max-w-full overflow-x-auto" role="group" aria-label="Hazır aralıklar">
            {PRESETS.map((p) => (
              <button key={p.key} type="button" aria-pressed={preset === p.key} onClick={() => applyPreset(p.key, p.ms)}>
                {p.label}
              </button>
            ))}
          </div>
          <div className="segmented" role="group" aria-label="Görünüm">
            <button type="button" aria-pressed={view === "single"} onClick={() => setView("single")}>
              Tek parametre
            </button>
            <button type="button" aria-pressed={view === "compare"} onClick={() => setView("compare")} data-testid="compare-toggle">
              Karşılaştır
            </button>
          </div>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1 text-sm">
            <span className="text-mist">Başlangıç (TSİ)</span>
            <input
              type="datetime-local"
              className="field"
              value={toLocalInput(from)}
              onChange={(e) => onCustom("from", e.target.value)}
              data-testid="from-input"
            />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            <span className="text-mist">Bitiş (TSİ)</span>
            <input
              type="datetime-local"
              className="field"
              value={toLocalInput(to)}
              onChange={(e) => onCustom("to", e.target.value)}
              data-testid="to-input"
            />
          </label>
          <button type="button" className="btn btn-primary" onClick={downloadCsv} data-testid="csv-download" disabled={!source}>
            <Download className="size-4" aria-hidden />
            CSV indir
          </button>
          {rangeError && (
            <p role="alert" className="text-sm text-crit">
              {rangeError}
            </p>
          )}
        </div>
      </section>

      {view === "single" ? (
        <section className="surface min-w-0 p-4 sm:p-5" aria-label="Parametre grafiği">
          <div role="tablist" aria-label="Parametre" className="segmented mb-4">
            {params.map((p) => (
              <button key={p} role="tab" type="button" aria-selected={parameter === p} onClick={() => setParameter(p)}>
                {PARAMETER_META[p].shortLabel}
              </button>
            ))}
          </div>
          <HistoryChart parameter={parameter} from={from} to={to} height={380} />
        </section>
      ) : (
        <div className="grid grid-cols-1 gap-4 [&>*]:min-w-0" data-testid="compare-view">
          <p className="text-sm text-mist">
            Her parametre kendi ekseninde gösterilir; farklı birimler aynı eksende birleştirilmez. Zaman ekseni ortaktır.
          </p>
          {params.map((p) => (
            <section key={p} className="surface p-4" aria-label={`${PARAMETER_META[p].label} grafiği`}>
              <h2 className="mb-1 text-base font-semibold">
                {PARAMETER_META[p].label}{" "}
                {PARAMETER_META[p].unit && <span className="font-normal text-mist">({PARAMETER_META[p].unit})</span>}
              </h2>
              <HistoryChart parameter={p} from={from} to={to} height={190} compact />
            </section>
          ))}
        </div>
      )}
    </div>
  );
}

function HistoryChart({
  parameter,
  from,
  to,
  height,
  compact = false,
}: {
  parameter: Parameter;
  from: number;
  to: number;
  height: number;
  compact?: boolean;
}) {
  const series = useSeries({ parameter, from, to, maxPoints: compact ? 500 : 1000 });
  const colors = useThemeColors();
  const settings = useStore((s) => s.settings);
  const alerts = useStore((s) => s.alerts);
  const reduced = usePrefersReducedMotion();
  const mobile = useMediaQuery("(max-width: 640px)");
  const option = useMemo(
    () =>
      colors
        ? buildSeriesOption({
            parameter,
            points: series.points,
            gaps: series.gaps,
            from: series.from,
            to: series.to,
            settings,
            alerts,
            colors,
            compact: compact || mobile,
            animate: !reduced,
            showZoom: !compact,
          })
        : null,
    [colors, parameter, series, settings, alerts, compact, mobile, reduced],
  );
  const summary = seriesSummary(parameter, series.points);
  return (
    <div>
      <div className="relative">
        {option ? (
          <EChart option={option} height={height} label={`${PARAMETER_META[parameter].label}. ${summary}`} />
        ) : (
          <div className="skeleton" style={{ height }} />
        )}
        {series.loading && <div className="absolute inset-x-0 top-0 h-0.5 animate-pulse bg-riffle" aria-hidden />}
        {series.error && (
          <p role="alert" className="absolute inset-0 grid place-items-center bg-abyss/80 text-sm">
            {series.error}
          </p>
        )}
      </div>
      <p className="mt-2 text-sm text-mist">
        {summary}
        {series.bucketMs > 5000 &&
          ` Her nokta ${series.bucketMs >= 3600_000 ? `${series.bucketMs / 3600_000} saatlik` : `${Math.round(series.bucketMs / 60_000)} dakikalık`} ortalamadır.`}
      </p>
    </div>
  );
}
