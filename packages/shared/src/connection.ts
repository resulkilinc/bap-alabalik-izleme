export type ConnectionState = "live" | "delayed" | "offline" | "never";

export interface ConnectionThresholds {
  staleAfterSeconds: number;
  offlineAfterSeconds: number;
}

/**
 * Son veri ≤ staleAfter: Canlı
 * staleAfter – offlineAfter: Gecikmeli
 * > offlineAfter: Çevrimdışı
 * Hiç veri yok: never
 */
export function getConnectionState(lastSeenAt: number | null | undefined, now: number, t: ConnectionThresholds): ConnectionState {
  if (lastSeenAt == null || !Number.isFinite(lastSeenAt)) return "never";
  const ageSec = Math.max(0, (now - lastSeenAt) / 1000);
  if (ageSec <= t.staleAfterSeconds) return "live";
  if (ageSec <= t.offlineAfterSeconds) return "delayed";
  return "offline";
}

export const CONNECTION_LABEL: Record<ConnectionState, string> = {
  live: "Canlı",
  delayed: "Gecikmeli",
  offline: "Çevrimdışı",
  never: "Veri yok",
};
