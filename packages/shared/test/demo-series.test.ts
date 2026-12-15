import { describe, expect, it } from "vitest";
import {
  DEMO_CYCLE_MS,
  DEMO_SETTINGS,
  bucketReadings,
  chooseBucketMs,
  csvCell,
  demoIsGap,
  demoReading,
  demoSeries,
  findGaps,
  rawSeriesWithGaps,
  replayAlarms,
} from "../src";

describe("demo üretici", () => {
  const start = Date.parse("2026-12-15T09:00:00Z"); // döngü başı (:00)
  it("deterministiktir", () => {
    expect(demoReading(start + 123_456)).toEqual(demoReading(start + 123_456));
  });
  it("değerler gerçekçi aralıktadır", () => {
    for (const r of demoSeries(start, start + 2 * DEMO_CYCLE_MS)) {
      expect(r.temperatureC!).toBeGreaterThan(10);
      expect(r.temperatureC!).toBeLessThan(19.5);
      expect(r.ph!).toBeGreaterThan(6.9);
      expect(r.ph!).toBeLessThan(7.6);
      expect(r.tdsPpm!).toBeGreaterThan(170);
      expect(r.tdsPpm!).toBeLessThan(250);
    }
  });
  it("bağlantı gecikmesi senaryosu: 27. dakikada veri yok", () => {
    expect(demoIsGap(start + 27 * 60_000 + 10_000)).toBe(true);
    expect(demoReading(start + 27 * 60_000 + 10_000)).toBeNull();
    expect(demoIsGap(start + 5 * 60_000)).toBe(false);
  });
  it("kontrollü alarm senaryosu: saatte bir sıcaklık, her yarım saatte TDS alarmı", () => {
    const alerts = replayAlarms(demoSeries(start, start + 2 * DEMO_CYCLE_MS), DEMO_SETTINGS, "D");
    expect(alerts.filter((a) => a.parameter === "temperature")).toHaveLength(1);
    expect(alerts.filter((a) => a.parameter === "tds").length).toBeGreaterThanOrEqual(2);
    expect(alerts.some((a) => a.parameter === "temperature" && a.severity === "caution")).toBe(true);
    expect(alerts.some((a) => a.parameter === "tds")).toBe(true);
    // 24 saat boyunca kritik alarm üretmez (demo yalnızca kontrollü Dikkat senaryosu içerir)
    const day = replayAlarms(demoSeries(start, start + 24 * 3600_000), DEMO_SETTINGS, "D");
    expect(day.some((a) => a.severity === "critical")).toBe(false);
  });
});

describe("seyreltme ve boşluklar", () => {
  const start = Date.parse("2026-12-15T09:00:00Z");
  it("kova boyu sınırlı nokta üretir", () => {
    expect(chooseBucketMs(30 * 86400_000, 1200)).toBeGreaterThanOrEqual(30 * 60_000);
    expect(chooseBucketMs(15 * 60_000, 1200)).toBe(5000);
  });
  it("boş kova null olur (çizgi kırılır)", () => {
    const rs = demoSeries(start, start + 3600_000).filter((r) => r.t < start + 600_000 || r.t > start + 1200_000);
    const pts = bucketReadings(rs, "temperature", start, start + 3600_000, 60_000);
    expect(pts).toHaveLength(60);
    expect(pts[15]!.avg).toBeNull();
    expect(pts[5]!.avg).not.toBeNull();
    expect(pts[5]!.min!).toBeLessThanOrEqual(pts[5]!.max!);
  });
  it("ham seride boşluğa null eklenir", () => {
    const rs = demoSeries(start, start + 120_000).filter((r) => r.t < start + 40_000 || r.t > start + 100_000);
    const pts = rawSeriesWithGaps(rs, "ph", 30_000);
    expect(pts.some((p) => p.avg === null)).toBe(true);
  });
  it("sensör hatası ile veri boşluğu ayrı sayılır", () => {
    const rs = demoSeries(start, start + 60_000).map((r, i) => (i === 3 ? { ...r, ph: null } : r));
    const pts = bucketReadings(rs, "ph", start, start + 60_000, 60_000);
    expect(pts[0]!.err).toBe(1);
    expect(pts[0]!.n).toBe(rs.filter((r) => r.t < start + 60_000).length - 1);
  });
  it("findGaps", () => {
    expect(findGaps([0, 5, 10, 100, 105], 30)).toEqual([[10, 100]]);
    expect(findGaps([], 30, 0, 50)).toEqual([[0, 50]]);
  });
  it("CSV hücresi formül enjeksiyonuna karşı korunur", () => {
    expect(csvCell("=HYPERLINK(1)")).toBe("'=HYPERLINK(1)");
    expect(csvCell('a,"b"')).toBe('"a,""b"""');
    expect(csvCell(12.5)).toBe("12.5");
    expect(csvCell(null)).toBe("");
  });
});
