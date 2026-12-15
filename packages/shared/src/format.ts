export const TIME_ZONE = "Europe/Istanbul";
export const TIME_ZONE_LABEL = "TSİ (UTC+3)";

const timeFmt = new Intl.DateTimeFormat("tr-TR", {
  timeZone: TIME_ZONE,
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hour12: false,
});
const dateTimeFmt = new Intl.DateTimeFormat("tr-TR", {
  timeZone: TIME_ZONE,
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hour12: false,
});
const shortDateTimeFmt = new Intl.DateTimeFormat("tr-TR", {
  timeZone: TIME_ZONE,
  day: "2-digit",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

/** UTC epoch ms → "19:32:05" (İstanbul) */
export function formatTime(t: number): string {
  return timeFmt.format(t);
}
/** UTC epoch ms → "15.12.2026 19:32:05" (İstanbul) */
export function formatDateTime(t: number): string {
  return dateTimeFmt.format(t);
}
/** UTC epoch ms → "15 Ara 19:32" (İstanbul) */
export function formatShortDateTime(t: number): string {
  return shortDateTimeFmt.format(t);
}

/** "az önce", "12 saniye önce", "4 dakika önce", "2 saat önce", "3 gün önce" */
export function formatRelative(t: number, now: number): string {
  const s = Math.round((now - t) / 1000);
  if (s < 3) return "az önce";
  if (s < 60) return `${s} saniye önce`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} dakika önce`;
  const h = Math.floor(m / 60);
  if (h < 48) return `${h} saat önce`;
  return `${Math.floor(h / 24)} gün önce`;
}

/** Saniye cinsinden süre → "3 dk 20 sn", "1 sa 5 dk" */
export function formatDuration(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  if (s < 60) return `${s} sn`;
  const m = Math.floor(s / 60);
  if (m < 60) return s % 60 ? `${m} dk ${s % 60} sn` : `${m} dk`;
  const h = Math.floor(m / 60);
  return m % 60 ? `${h} sa ${m % 60} dk` : `${h} sa`;
}

const numberFmts = new Map<number, Intl.NumberFormat>();
/** Türkçe sayı biçimi (ondalık virgül). Biçimlendiriciler önbelleğe alınır (sık çağrılır). */
export function formatNumber(v: number | null | undefined, digits: number): string {
  if (v == null || !Number.isFinite(v)) return "—";
  let f = numberFmts.get(digits);
  if (!f) {
    f = new Intl.NumberFormat("tr-TR", { minimumFractionDigits: digits, maximumFractionDigits: digits });
    numberFmts.set(digits, f);
  }
  return f.format(v);
}
