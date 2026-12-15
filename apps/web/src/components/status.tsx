"use client";

import {
  CONNECTION_LABEL,
  OVERALL_LABEL,
  formatRelative,
  formatDateTime,
  TIME_ZONE_LABEL,
  type ConnectionState,
  type OverallStatus,
} from "@bap/shared";
import { AlertOctagon, AlertTriangle, CheckCircle2, CircleSlash, CloudOff, FlaskConical, Radio, Cpu } from "lucide-react";
import { useConnection, useNow, useStore } from "@/lib/hooks";
import { cn } from "@/lib/cn";

/** Durum → renk (CSS değişkeni). Renk tek başına anlam taşımaz; her yerde ikon ve metin eşlik eder. */
export const STATUS_COLOR: Record<string, string> = {
  normal: "var(--c-ok)",
  live: "var(--c-ok)",
  caution: "var(--c-warn)",
  delayed: "var(--c-warn)",
  watch: "var(--c-warn)",
  critical: "var(--c-crit)",
  offline: "var(--c-off)",
  never: "var(--c-off)",
  unknown: "var(--c-off)",
  sensor_error: "var(--c-err)",
};

export function StatusIcon({ status, className }: { status: string; className?: string }) {
  const p = { className: cn("size-4 shrink-0", className), "aria-hidden": true } as const;
  switch (status) {
    case "normal":
      return <CheckCircle2 {...p} />;
    case "caution":
    case "watch":
      return <AlertTriangle {...p} />;
    case "critical":
      return <AlertOctagon {...p} />;
    case "sensor_error":
      return <Cpu {...p} />;
    case "offline":
      return <CloudOff {...p} />;
    default:
      return <CircleSlash {...p} />;
  }
}

export function OverallBadge({ status, size = "md" }: { status: OverallStatus; size?: "md" | "lg" }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border font-display font-semibold",
        size === "lg" ? "px-4 py-1.5 text-lg" : "px-2.5 py-0.5 text-sm",
      )}
      style={{
        color: STATUS_COLOR[status],
        borderColor: `color-mix(in oklab, ${STATUS_COLOR[status]} 45%, transparent)`,
        background: `color-mix(in oklab, ${STATUS_COLOR[status]} 12%, transparent)`,
      }}
    >
      <StatusIcon status={status} className={size === "lg" ? "size-5" : undefined} />
      {OVERALL_LABEL[status]}
    </span>
  );
}

/** Canlı/Gecikmeli/Çevrimdışı göstergesi. Rengin yanında metin ve nokta biçimi de değişir. */
export function ConnectionPill({ className, showAge = true }: { className?: string; showAge?: boolean }) {
  const now = useNow(1000);
  const state = useConnection(now);
  const lastSeenAt = useStore((s) => s.lastSeenAt);
  return (
    <span
      className={cn("inline-flex items-center gap-2 text-sm", className)}
      role="status"
      aria-live="polite"
      data-testid="connection-state"
      data-state={state}
    >
      <ConnectionDot state={state} />
      <span className="font-semibold" style={{ color: STATUS_COLOR[state] }}>
        {CONNECTION_LABEL[state]}
      </span>
      {showAge && lastSeenAt !== null && (
        <span className="text-mist" title={`${formatDateTime(lastSeenAt)} ${TIME_ZONE_LABEL}`}>
          <span className="sr-only">Son veri </span>
          {formatRelative(lastSeenAt, now)}
        </span>
      )}
    </span>
  );
}

export function ConnectionDot({ state, className }: { state: ConnectionState; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "inline-block size-2.5 rounded-full transition-colors duration-700",
        state === "live" && "live-dot",
        state === "delayed" && "ring-2 ring-inset ring-[var(--c-warn)] !bg-transparent",
        className,
      )}
      style={{ background: STATUS_COLOR[state] }}
    />
  );
}

/** Demo ve gerçek veri her ekranda açıkça ayrılır. */
export function SourceBadge({ className }: { className?: string }) {
  const source = useStore((s) => s.source);
  if (!source) return <span className={cn("skeleton inline-block h-6 w-24 rounded-full", className)} aria-hidden />;
  const demo = source === "demo";
  return (
    <span
      data-testid="source-badge"
      data-source={source}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-sm font-semibold",
        demo
          ? "border-[color-mix(in_oklab,var(--c-err)_55%,transparent)] text-err"
          : "border-[color-mix(in_oklab,var(--c-riffle)_50%,transparent)] text-riffle",
        className,
      )}
      title={demo ? "Gösterilen değerler simülasyondur, gerçek ölçüm değildir" : "ESP32 cihazından gelen gerçek ölçümler"}
    >
      {demo ? <FlaskConical className="size-3.5" aria-hidden /> : <Radio className="size-3.5" aria-hidden />}
      {demo ? "Demo veri" : "Gerçek veri"}
    </span>
  );
}
