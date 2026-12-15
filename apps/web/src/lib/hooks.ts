"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { buildRiskSummary, getConnectionState, type RiskSummary } from "@bap/shared";
import { store, type StoreState } from "./store";

/**
 * Seçici ile abonelik: yalnızca seçilen dilim değişince yeniden çizilir.
 * Her telemetri mesajında tüm sayfa render edilmez.
 */
export function useStore<T>(selector: (s: StoreState) => T, equal: (a: T, b: T) => boolean = Object.is): T {
  const cache = useRef<{ v: T } | null>(null);
  const get = () => {
    const next = selector(store.getState());
    if (cache.current && equal(cache.current.v, next)) return cache.current.v;
    cache.current = { v: next };
    return next;
  };
  const getServer = () => selector(store.getServerState());
  return useSyncExternalStore(store.subscribe, get, getServer);
}

export function useStartStore() {
  useEffect(() => {
    store.start();
  }, []);
}

/** Saniyelik saat (göreli zaman metinleri için). Yalnızca kullanan bileşen yeniden çizilir. */
export function useNow(intervalMs = 1000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}

export function useConnection(now: number) {
  const lastSeenAt = useStore((s) => s.lastSeenAt);
  const settings = useStore((s) => s.settings);
  return getConnectionState(lastSeenAt, now, settings);
}

export function useRiskSummary(now: number): RiskSummary {
  const state = useStore((s) => s);
  return buildRiskSummary({
    activeAlerts: state.alerts.filter((a) => a.endedAt === null),
    latest: state.latest,
    recent: state.readings,
    classifications: state.classifications,
    lastSeenAt: state.lastSeenAt,
    now,
    settings: state.settings,
  });
}

export function usePrefersReducedMotion(): boolean {
  return useSyncExternalStore(
    (cb) => {
      const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
      mq.addEventListener("change", cb);
      return () => mq.removeEventListener("change", cb);
    },
    () => window.matchMedia("(prefers-reduced-motion: reduce)").matches,
    () => false,
  );
}

export function useMediaQuery(q: string): boolean {
  return useSyncExternalStore(
    (cb) => {
      const mq = window.matchMedia(q);
      mq.addEventListener("change", cb);
      return () => mq.removeEventListener("change", cb);
    },
    () => window.matchMedia(q).matches,
    () => false,
  );
}

const noopSubscribe = () => () => {};
/** Hidrasyon sonrası true. Saate bağlı içerikte sunucu/istemci uyumsuzluğunu önler. */
export function useMounted(): boolean {
  return useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false,
  );
}
