"use client";

import { ArrowDownRight, ArrowRight, ArrowUpRight, HelpCircle } from "lucide-react";
import {
  PARAMETER_META,
  SEVERITY_LABEL,
  TREND_LABEL,
  computeTrend,
  formatNumber,
  formatRelative,
  formatTime,
  readingValue,
  type Classification,
  type DeviceSettings,
  type Parameter,
  type Trend,
} from "@bap/shared";
import { useConnection, useNow, useStore } from "@/lib/hooks";
import { cn } from "@/lib/cn";
import { AnimatedNumber } from "@/components/ui/AnimatedNumber";
import { Sparkline } from "@/components/ui/Sparkline";
import { InfoTip } from "@/components/ui/InfoTip";
import { STATUS_COLOR, StatusIcon } from "@/components/status";

const SENSOR_STATE_LABEL: Record<string, string> = {
  ok: "Sensör çalışıyor",
  error: "Sensör hatası",
  disconnected: "Sensör bağlı değil",
  calibrating: "Kalibrasyonda",
};

export function TrendGlyph({ trend, className }: { trend: Trend; className?: string }) {
  const p = { className: cn("size-4", className), "aria-hidden": true } as const;
  if (trend === "rising") return <ArrowUpRight {...p} />;
  if (trend === "falling") return <ArrowDownRight {...p} />;
  if (trend === "stable") return <ArrowRight {...p} />;
  return <HelpCircle {...p} />;
}

function rangeText(p: Parameter, s: DeviceSettings): string {
  if (p === "temperature") return `Tercih bandı ${formatNumber(s.temperatureMin, 0)}–${formatNumber(s.temperatureMax, 0)} °C`;
  if (p === "ph") return `Güvenli aralık ${formatNumber(s.phMin, 1)}–${formatNumber(s.phMax, 1)}`;
  if (p === "tds")
    return s.tdsBaseline !== null
      ? `Başlangıç ${formatNumber(s.tdsBaseline, 0)} ppm, ±%${s.tdsChangeWarningPercent} izlenir`
      : "Başlangıç değeri tanımlı değil";
  return "Bilgi amaçlı";
}

export function SensorCard({ parameter }: { parameter: Parameter }) {
  const meta = PARAMETER_META[parameter];
  const now = useNow(1000);
  const connection = useConnection(now);
  const latest = useStore((s) => s.latest);
  const previous = useStore((s) => s.previous);
  const readings = useStore((s) => s.readings);
  const settings = useStore((s) => s.settings);
  const cls = useStore((s) => (parameter === "ec" ? undefined : s.classifications[parameter]));
  const calibration = useStore((s) => s.calibrations.find((c) => c.sensorType === parameter));
  const ready = useStore((s) => s.ready);

  if (!ready) return <SensorCardSkeleton />;

  const value = latest ? readingValue(latest, parameter) : null;
  const prev = previous ? readingValue(previous, parameter) : null;
  const sensorState = latest?.sensorStatus[parameter] ?? null;
  const stale = connection === "delayed" || connection === "offline";
  const level = parameter === "ec" ? (value === null && latest ? "sensor_error" : "normal") : (cls?.level ?? "normal");
  const color = STATUS_COLOR[level];
  const trend = parameter === "ec" ? "unknown" : computeTrend(readings, parameter, latest?.t ?? now);
  const delta = value !== null && prev !== null ? value - prev : null;
  const band =
    parameter === "temperature"
      ? { lower: settings.temperatureMin, upper: settings.temperatureMax }
      : parameter === "ph"
        ? { lower: settings.phMin, upper: settings.phMax }
        : parameter === "tds" && settings.tdsBaseline !== null
          ? {
              lower: settings.tdsBaseline * (1 - settings.tdsChangeWarningPercent / 100),
              upper: settings.tdsBaseline * (1 + settings.tdsChangeWarningPercent / 100),
            }
          : undefined;

  return (
    <article
      key={level}
      data-testid={`sensor-card-${parameter}`}
      data-level={level}
      aria-labelledby={`card-${parameter}-title`}
      className={cn("surface relative flex flex-col gap-3 p-4 sm:p-5", (level === "caution" || level === "critical") && "alarm-glow")}
      style={{
        ["--glow" as string]: color,
        borderColor: level === "normal" ? undefined : `color-mix(in oklab, ${color} 55%, var(--c-line))`,
      }}
    >
      <header className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-1">
          <h3 id={`card-${parameter}-title`} className="text-base font-semibold text-glacier">
            {meta.shortLabel}
          </h3>
          <InfoTip label={`${meta.shortLabel} hakkında bilgi`}>
            {meta.description}
            {parameter === "tds" && <strong className="mt-2 block font-semibold">TDS tek başına kirlilik teşhisi değildir.</strong>}
            {parameter === "ec" && <strong className="mt-2 block font-semibold">EC, TDS ile aynı büyüklük değildir.</strong>}
          </InfoTip>
        </div>
        <span
          className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold"
          style={{ color, background: `color-mix(in oklab, ${color} 13%, transparent)` }}
        >
          <StatusIcon status={level} className="size-3.5" />
          {SEVERITY_LABEL[level]}
        </span>
      </header>

      <div className={cn("flex items-end gap-2 transition-opacity duration-700", stale && "opacity-55")}>
        {value === null ? (
          <span className="num-big text-5xl font-semibold text-mist" aria-label="Değer yok">
            —
          </span>
        ) : (
          <AnimatedNumber
            value={value}
            digits={meta.digits}
            className="num-big text-5xl font-semibold leading-none tracking-tight text-glacier"
          />
        )}
        {meta.unit && <span className="pb-1 text-lg text-mist">{meta.unit}</span>}
        {trend !== "unknown" && (
          <span className="ml-auto flex items-center gap-1 pb-1 text-sm text-mist" title={`Son 10 dakikada ${TREND_LABEL[trend]}`}>
            <TrendGlyph trend={trend} />
            <span className="sr-only">Eğilim:</span>
            {TREND_LABEL[trend]}
          </span>
        )}
      </div>

      {parameter === "ph" && value !== null && <PhScale value={value} min={settings.phMin} max={settings.phMax} />}
      {parameter === "tds" && <TdsChange value={value} baseline={settings.tdsBaseline} cls={cls} />}

      <Sparkline readings={readings} parameter={parameter} color={meta.color} band={band} now={latest?.t ?? now} />

      <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-sm">
        <dt className="text-mist">Önceki ölçüme göre</dt>
        <dd className="num text-right text-glacier">
          {delta === null ? "—" : `${delta > 0 ? "+" : delta < 0 ? "−" : "±"}${formatNumber(Math.abs(delta), meta.digits)}`}
        </dd>
        <dt className="text-mist">Aralık</dt>
        <dd className="text-right text-glacier">{rangeText(parameter, settings)}</dd>
        {(parameter === "ph" || parameter === "tds" || parameter === "ec") && (
          <>
            <dt className="text-mist">Kalibrasyon</dt>
            <dd className="text-right text-glacier">{calibration ? formatRelative(calibration.performedAt, now) : "Kayıt yok"}</dd>
          </>
        )}
        <dt className="text-mist">Sensör</dt>
        <dd className="text-right" style={{ color: sensorState && sensorState !== "ok" ? "var(--c-err)" : undefined }}>
          {sensorState ? SENSOR_STATE_LABEL[sensorState] : "Bilinmiyor"}
        </dd>
      </dl>

      <footer className="mt-auto border-t border-line pt-2 text-xs text-mist">
        {latest ? (
          <>
            Son ölçüm <span className="num">{formatTime(latest.t)}</span>
            {stale ? (
              <span className="font-semibold text-warn">, canlı değil: {formatRelative(latest.t, now)}</span>
            ) : (
              <>, {formatRelative(latest.t, now)}</>
            )}
          </>
        ) : (
          "Henüz ölçüm alınmadı"
        )}
      </footer>
      {cls && cls.level !== "normal" && <p className="sr-only">{cls.message}</p>}
    </article>
  );
}

function PhScale({ value, min, max }: { value: number; min: number; max: number }) {
  const pos = (v: number) => `${Math.min(100, Math.max(0, (v / 14) * 100))}%`;
  const side = value < 6.8 ? "Asidik yönde" : value > 7.2 ? "Alkali yönde" : "Nötre yakın";
  return (
    <div>
      <div className="relative h-2 rounded-full bg-[linear-gradient(90deg,#d9705a_0%,#d9b25a_35%,#4fc9a0_50%,#4a9fd8_70%,#7d74d6_100%)] opacity-80">
        <span
          className="absolute inset-y-[-3px] rounded-sm border border-glacier/70"
          style={{ left: pos(min), width: `calc(${pos(max)} - ${pos(min)})` }}
          aria-hidden
        />
        <span
          className="absolute top-1/2 size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-abyss bg-glacier shadow"
          style={{ left: pos(value) }}
          aria-hidden
        />
      </div>
      <div className="mt-1.5 flex justify-between text-xs text-mist">
        <span>Asidik</span>
        <span className="font-semibold text-glacier">{side}</span>
        <span>Alkali</span>
      </div>
    </div>
  );
}

function TdsChange({ value, baseline, cls }: { value: number | null; baseline: number | null; cls: Classification | undefined }) {
  if (value === null) return null;
  const pct = baseline ? ((value - baseline) / baseline) * 100 : null;
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <span className="text-mist">Başlangıca göre</span>
      <span className="num font-semibold text-glacier">
        {pct === null ? "tanımsız" : `${pct >= 0 ? "+" : "−"}%${formatNumber(Math.abs(pct), 1)}`}
      </span>
      {cls?.direction === "sudden" && (
        <span
          className="rounded-full bg-[color-mix(in_oklab,var(--c-warn)_16%,transparent)] px-2 py-0.5 text-xs font-semibold text-warn"
          data-testid="tds-sudden"
        >
          Ani değişim
        </span>
      )}
    </div>
  );
}

export function SensorCardSkeleton() {
  return (
    <div className="surface flex min-h-[380px] flex-col gap-4 p-5" aria-hidden>
      <div className="skeleton h-5 w-24" />
      <div className="skeleton h-12 w-40" />
      <div className="skeleton h-12 w-full" />
      <div className="skeleton h-16 w-full" />
    </div>
  );
}
