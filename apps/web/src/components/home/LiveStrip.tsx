"use client";

import Link from "next/link";
import { PARAMETER_META, readingValue, formatRelative } from "@bap/shared";
import { useConnection, useNow, useStore } from "@/lib/hooks";
import { AnimatedNumber } from "@/components/ui/AnimatedNumber";
import { ConnectionDot, SourceBadge, STATUS_COLOR } from "@/components/status";
import { CONNECTION_LABEL } from "@bap/shared";
import { cn } from "@/lib/cn";

/** Hero içindeki canlı değer şeridi: sitenin ölçüm yaptığının ilk kanıtı. */
export function LiveStrip() {
  const now = useNow(1000);
  const latest = useStore((s) => s.latest);
  const ready = useStore((s) => s.ready);
  const conn = useConnection(now);
  const stale = conn === "delayed" || conn === "offline";
  return (
    <Link href="/dashboard" className="glass group block p-5 text-glacier transition-colors hover:border-riffle" data-testid="live-strip">
      <div className="flex items-center justify-between gap-3">
        <span className="flex items-center gap-2 text-sm">
          <ConnectionDot state={conn} />
          <span style={{ color: STATUS_COLOR[conn] }} className="font-semibold">
            {CONNECTION_LABEL[conn]}
          </span>
          {latest && <span className="text-mist">{formatRelative(latest.t, now)}</span>}
        </span>
        <SourceBadge />
      </div>
      <dl className={cn("mt-4 grid grid-cols-3 gap-3 transition-opacity", stale && "opacity-55")}>
        {(["temperature", "ph", "tds"] as const).map((p) => {
          const m = PARAMETER_META[p];
          const v = latest ? readingValue(latest, p) : null;
          return (
            <div key={p} className="min-w-0">
              <dt className="text-sm text-mist">{m.shortLabel}</dt>
              <dd className="mt-1 flex items-baseline gap-1">
                {ready ? (
                  <AnimatedNumber value={v} digits={m.digits} className="num-big text-3xl font-semibold leading-none" />
                ) : (
                  <span className="skeleton inline-block h-8 w-16" />
                )}
                <span className="text-sm text-mist">{m.unit}</span>
              </dd>
            </div>
          );
        })}
      </dl>
    </Link>
  );
}
