"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ChevronLeft, ChevronRight, Maximize, Minimize, Pause, Play, X } from "lucide-react";
import {
  ALARM_PARAMETER_LABEL,
  OVERALL_LABEL,
  PARAMETER_META,
  SEVERITY_LABEL,
  TIME_ZONE_LABEL,
  formatDuration,
  formatRelative,
  formatTime,
  readingValue,
} from "@bap/shared";
import { useConnection, useMounted, useNow, useRiskSummary, useStore } from "@/lib/hooks";
import { SceneHost } from "@/components/three/SceneHost";
import { AnimatedNumber } from "@/components/ui/AnimatedNumber";
import { ConnectionPill, SourceBadge, STATUS_COLOR, StatusIcon } from "@/components/status";
import { MainChart } from "@/components/charts/MainChart";
import { cn } from "@/lib/cn";

const SLIDES = ["Anlık değerler", "Son 30 dakika", "Veri akışı"] as const;
const SLIDE_MS = 15_000;

export function PresentationView() {
  const [slide, setSlide] = useState(0);
  const [playing, setPlaying] = useState(true);
  const [fullscreen, setFullscreen] = useState(false);
  const ready = useStore((s) => s.ready);

  const go = useCallback((d: number) => setSlide((s) => (s + d + SLIDES.length) % SLIDES.length), []);
  const toggleFs = useCallback(async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch {
      /* tarayıcı izin vermedi */
    }
  }, []);

  useEffect(() => {
    if (!playing) return;
    const id = setTimeout(() => go(1), SLIDE_MS);
    return () => clearTimeout(id);
  }, [playing, slide, go]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
      if (e.key === "ArrowRight") go(1);
      else if (e.key === "ArrowLeft") go(-1);
      else if (e.key === " ") {
        e.preventDefault();
        setPlaying((p) => !p);
      } else if (e.key.toLowerCase() === "f") void toggleFs();
    };
    const onFs = () => setFullscreen(!!document.fullscreenElement);
    window.addEventListener("keydown", onKey);
    document.addEventListener("fullscreenchange", onFs);
    return () => {
      window.removeEventListener("keydown", onKey);
      document.removeEventListener("fullscreenchange", onFs);
    };
  }, [go, toggleFs]);

  return (
    <div className="relative min-h-[100svh] overflow-hidden bg-[#061726] text-[#e4f1f3]" data-theme="dark" data-testid="presentation">
      <SceneHost scrollParallax={false} showBeacons={false} forceLow className="opacity-60" />
      <div
        className="pointer-events-none absolute inset-0 bg-[linear-gradient(180deg,rgba(6,23,38,0.75),rgba(6,23,38,0.5)_40%,rgba(6,23,38,0.9))]"
        aria-hidden
      />

      <div className="relative flex min-h-[100svh] flex-col px-[3vw] py-[2.5vh]">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="font-display text-[clamp(1.1rem,1.6vw,2rem)] font-bold">Alabalık su kalitesi izleme</p>
            <p className="text-[clamp(0.85rem,1vw,1.2rem)] text-[#9dbbc8]">Kahramanmaraş Sütçü İmam Üniversitesi, BAP projesi</p>
          </div>
          <div className="flex min-h-8 items-center gap-4 whitespace-nowrap text-[clamp(0.9rem,1.1vw,1.3rem)]">
            <SourceBadge />
            <ConnectionPill />
            <Clock />
          </div>
        </header>

        <main id="icerik" className="flex flex-1 flex-col justify-start pt-[7vh] pb-[3vh]" aria-live="polite">
          <h1 className="sr-only">Sunum modu: {SLIDES[slide]}</h1>
          {!ready && <div className="h-[50vh]" aria-busy="true" />}
          {ready && slide === 0 && <ValuesSlide />}
          {ready && slide === 1 && (
            <div className="grid grid-cols-1 gap-[2vw] lg:grid-cols-[minmax(0,2.2fr)_minmax(0,1fr)]">
              <div className="presentation-chart">
                <MainChart
                  defaultRange="15m"
                  height={Math.round(typeof window !== "undefined" ? window.innerHeight * 0.48 : 420)}
                  compact
                />
              </div>
              <AlarmColumn />
            </div>
          )}
          {ready && slide === 2 && <FlowSlide />}
        </main>

        <footer className="flex flex-wrap items-center justify-between gap-3">
          <nav className="flex items-center gap-2" aria-label="Sunum bölümleri">
            {SLIDES.map((s, i) => (
              <button
                key={s}
                type="button"
                onClick={() => setSlide(i)}
                aria-current={slide === i ? "step" : undefined}
                className={cn(
                  "rounded-full px-4 py-2 text-[clamp(0.85rem,1vw,1.15rem)] transition-colors",
                  slide === i ? "bg-[#10304a] text-[#e4f1f3]" : "text-[#9dbbc8] hover:text-[#e4f1f3]",
                )}
              >
                {s}
              </button>
            ))}
          </nav>
          <div className="flex items-center gap-1">
            <button type="button" className="btn btn-quiet btn-icon" onClick={() => go(-1)} aria-label="Önceki bölüm">
              <ChevronLeft className="size-5" aria-hidden />
            </button>
            <button
              type="button"
              className="btn btn-quiet btn-icon"
              onClick={() => setPlaying((p) => !p)}
              aria-label={playing ? "Otomatik geçişi durdur" : "Otomatik geçişi başlat"}
              data-testid="presentation-play"
            >
              {playing ? <Pause className="size-5" aria-hidden /> : <Play className="size-5" aria-hidden />}
            </button>
            <button
              type="button"
              className="btn btn-quiet btn-icon"
              onClick={() => go(1)}
              aria-label="Sonraki bölüm"
              data-testid="presentation-next"
            >
              <ChevronRight className="size-5" aria-hidden />
            </button>
            <button
              type="button"
              className="btn btn-quiet btn-icon"
              onClick={() => void toggleFs()}
              aria-label={fullscreen ? "Tam ekrandan çık" : "Tam ekran"}
            >
              {fullscreen ? <Minimize className="size-5" aria-hidden /> : <Maximize className="size-5" aria-hidden />}
            </button>
            <Link href="/dashboard" className="btn btn-quiet btn-icon" aria-label="Sunum modundan çık">
              <X className="size-5" aria-hidden />
            </Link>
          </div>
        </footer>
        {playing && (
          <div className="absolute inset-x-0 bottom-0 h-0.5 bg-[#1f4862]" aria-hidden>
            <div key={slide} className="h-full origin-left bg-[#45d3c7]" style={{ animation: `progress ${SLIDE_MS}ms linear forwards` }} />
          </div>
        )}
      </div>
      <style>{`@keyframes progress{from{transform:scaleX(0)}to{transform:scaleX(1)}} .presentation-chart .surface{background:rgba(10,34,54,.78)}`}</style>
    </div>
  );
}

function Clock() {
  const now = useNow(1000);
  const mounted = useMounted();
  if (!mounted) return <span className="num text-[#9dbbc8]">--:--:--</span>;
  return (
    <span className="num text-[#9dbbc8]" aria-label={`Saat ${formatTime(now)} ${TIME_ZONE_LABEL}`}>
      {formatTime(now)}
    </span>
  );
}

function ValuesSlide() {
  const now = useNow(1000);
  const latest = useStore((s) => s.latest);
  const cls = useStore((s) => s.classifications);
  const conn = useConnection(now);
  const summary = useRiskSummary(now);
  const stale = conn === "delayed" || conn === "offline";
  return (
    <div className="flex flex-col gap-[4vh]">
      <div className="flex min-h-[clamp(3.5rem,6vw,6rem)] flex-wrap items-center gap-4">
        <span
          className="inline-flex items-center gap-3 rounded-full border-2 px-[1.6vw] py-[0.8vh] font-display text-[clamp(1.4rem,2.6vw,3.2rem)] font-bold"
          style={{ color: STATUS_COLOR[summary.overall], borderColor: STATUS_COLOR[summary.overall] }}
          data-testid="presentation-overall"
        >
          <StatusIcon status={summary.overall} className="size-[1em]" />
          {OVERALL_LABEL[summary.overall]}
        </span>
        {summary.items[0] && (
          <span className="min-w-0 flex-1 truncate text-[clamp(1rem,1.4vw,1.7rem)] text-[#c6dde4]">{summary.items[0].message}</span>
        )}
      </div>
      <dl className={cn("grid gap-[2vw] sm:grid-cols-3", stale && "opacity-55")}>
        {(["temperature", "ph", "tds"] as const).map((p) => {
          const m = PARAMETER_META[p];
          const level = cls[p]?.level ?? "normal";
          return (
            <div
              key={p}
              className="rounded-2xl border border-[#1f4862] bg-[rgba(10,34,54,0.7)] p-[2vw] backdrop-blur"
              style={{ borderColor: level !== "normal" ? STATUS_COLOR[level] : undefined }}
            >
              <dt className="flex items-center justify-between text-[clamp(1.1rem,1.6vw,2rem)] text-[#9dbbc8]">
                {m.shortLabel}
                <span
                  className="flex items-center gap-1.5 text-[clamp(0.9rem,1.1vw,1.35rem)] font-semibold"
                  style={{ color: STATUS_COLOR[level] }}
                >
                  <StatusIcon status={level} className="size-[1em]" />
                  {SEVERITY_LABEL[level]}
                </span>
              </dt>
              <dd className="mt-[1vh] flex items-baseline gap-2">
                <AnimatedNumber
                  value={latest ? readingValue(latest, p) : null}
                  digits={m.digits}
                  className="num-big text-[clamp(3.5rem,8vw,10rem)] font-semibold leading-none tracking-tight"
                />
                <span className="text-[clamp(1.2rem,2vw,2.6rem)] text-[#9dbbc8]">{m.unit}</span>
              </dd>
            </div>
          );
        })}
      </dl>
      <p className="text-[clamp(0.9rem,1.1vw,1.3rem)] text-[#9dbbc8]">
        {latest ? `Son ölçüm ${formatTime(latest.t)} ${TIME_ZONE_LABEL}, ${formatRelative(latest.t, now)}.` : "Ölçüm bekleniyor."} Çözünmüş
        oksijen bu sürümde ölçülmez.
      </p>
    </div>
  );
}

function AlarmColumn() {
  const now = useNow(5000);
  const alerts = useStore((s) => s.alerts);
  const active = alerts.filter((a) => a.endedAt === null);
  return (
    <section className="rounded-2xl border border-[#1f4862] bg-[rgba(10,34,54,0.78)] p-[1.6vw]" aria-labelledby="pres-alarms">
      <h2 id="pres-alarms" className="text-[clamp(1.2rem,1.6vw,2rem)] font-semibold">
        Aktif alarm
      </h2>
      {active.length === 0 ? (
        <p className="mt-3 text-[clamp(1rem,1.3vw,1.6rem)] text-[#9dbbc8]">Aktif alarm yok.</p>
      ) : (
        <ul className="mt-3 flex flex-col gap-4">
          {active.map((a) => (
            <li key={a.id} className="text-[clamp(1rem,1.25vw,1.55rem)]">
              <span className="flex items-center gap-2 font-semibold" style={{ color: STATUS_COLOR[a.severity] }}>
                <StatusIcon status={a.severity} className="size-[1em]" />
                {SEVERITY_LABEL[a.severity]}: {ALARM_PARAMETER_LABEL[a.parameter]}
              </span>
              <span className="mt-1 block text-[#c6dde4]">{a.message}</span>
              <span className="text-[#9dbbc8]">{formatDuration((now - a.startedAt) / 1000)} sürüyor</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function FlowSlide() {
  const steps = [
    ["Sensörler", "Sıcaklık, pH, TDS"],
    ["ESP32-S3", "Okuma ve kalibrasyon"],
    ["MQTT / HTTPS", "TLS ile iletim"],
    ["Sunucu", "Doğrulama, PostgreSQL, alarm"],
    ["Web paneli", "1 saniyeden kısa sürede"],
  ];
  return (
    <ol className="grid gap-[2vw] sm:grid-cols-5">
      {steps.map(([t, d], i) => (
        <li key={t} className="relative rounded-2xl border border-[#1f4862] bg-[rgba(10,34,54,0.72)] p-[1.6vw]">
          <span className="num text-[clamp(1.6rem,2.4vw,3rem)] font-bold text-[#45d3c7]">{i + 1}</span>
          <p className="mt-2 font-display text-[clamp(1.2rem,1.8vw,2.2rem)] font-semibold">{t}</p>
          <p className="mt-1 text-[clamp(0.95rem,1.2vw,1.5rem)] text-[#9dbbc8]">{d}</p>
        </li>
      ))}
    </ol>
  );
}
