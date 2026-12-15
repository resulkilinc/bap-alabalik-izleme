import { describe, expect, it } from "vitest";
import { formatDateTime, formatDuration, formatRelative, formatTime, getConnectionState } from "../src";

const T = { staleAfterSeconds: 30, offlineAfterSeconds: 120 };

describe("getConnectionState", () => {
  const now = 1_000_000_000;
  it("≤30 sn canlı", () => {
    expect(getConnectionState(now, now, T)).toBe("live");
    expect(getConnectionState(now - 30_000, now, T)).toBe("live");
  });
  it("30 sn–2 dk gecikmeli", () => {
    expect(getConnectionState(now - 30_001, now, T)).toBe("delayed");
    expect(getConnectionState(now - 120_000, now, T)).toBe("delayed");
  });
  it(">2 dk çevrimdışı", () => {
    expect(getConnectionState(now - 120_001, now, T)).toBe("offline");
  });
  it("hiç veri yoksa never", () => {
    expect(getConnectionState(null, now, T)).toBe("never");
  });
  it("eşikler ayarlanabilir", () => {
    expect(getConnectionState(now - 50_000, now, { staleAfterSeconds: 60, offlineAfterSeconds: 300 })).toBe("live");
  });
});

describe("tarih/saat dönüşümü (Europe/Istanbul)", () => {
  const t = Date.parse("2026-12-15T16:30:05Z");
  it("UTC'yi İstanbul saatine çevirir (+3)", () => {
    expect(formatTime(t)).toBe("19:30:05");
    expect(formatDateTime(t)).toBe("15.12.2026 19:30:05");
  });
  it("gün sınırında tarih doğru değişir", () => {
    expect(formatDateTime(Date.parse("2026-12-15T22:15:00Z"))).toBe("16.12.2026 01:15:00");
  });
  it("göreli zaman", () => {
    expect(formatRelative(t - 1000, t)).toBe("az önce");
    expect(formatRelative(t - 12_000, t)).toBe("12 saniye önce");
    expect(formatRelative(t - 4 * 60_000, t)).toBe("4 dakika önce");
    expect(formatRelative(t - 3 * 3600_000, t)).toBe("3 saat önce");
    expect(formatRelative(t - 3 * 86400_000, t)).toBe("3 gün önce");
  });
  it("süre biçimi", () => {
    expect(formatDuration(42)).toBe("42 sn");
    expect(formatDuration(200)).toBe("3 dk 20 sn");
    expect(formatDuration(3900)).toBe("1 sa 5 dk");
  });
});
