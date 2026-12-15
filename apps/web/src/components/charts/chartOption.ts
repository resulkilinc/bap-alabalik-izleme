import {
  PARAMETER_META,
  SEVERITY_LABEL,
  formatNumber,
  formatShortDateTime,
  formatTime,
  type AlertRecord,
  type DeviceSettings,
  type Parameter,
  type SeriesPoint,
} from "@bap/shared";
import type { EChartsCoreOption } from "echarts/core";

export interface ThemeColors {
  glacier: string;
  mist: string;
  line: string;
  grid: string;
  raised: string;
  ok: string;
  warn: string;
  crit: string;
  off: string;
  err: string;
  dark: boolean;
}

export function readThemeColors(): ThemeColors {
  const cs = getComputedStyle(document.documentElement);
  const v = (n: string) => cs.getPropertyValue(n).trim();
  return {
    glacier: v("--c-glacier"),
    mist: v("--c-mist"),
    line: v("--c-line"),
    grid: v("--chart-grid"),
    raised: v("--c-raised"),
    ok: v("--c-ok"),
    warn: v("--c-warn"),
    crit: v("--c-crit"),
    off: v("--c-off"),
    err: v("--c-err"),
    dark: document.documentElement.dataset.theme !== "light",
  };
}

export function thresholdLines(p: Parameter, s: DeviceSettings): { value: number; label: string; severity: "caution" | "critical" }[] {
  if (p === "temperature")
    return [
      { value: s.temperatureMin, label: `Tercih alt ${s.temperatureMin} °C`, severity: "caution" },
      { value: s.temperatureMax, label: `Tercih üst ${s.temperatureMax} °C`, severity: "caution" },
      { value: s.temperatureCriticalMax, label: `Kritik ${s.temperatureCriticalMax} °C`, severity: "critical" },
    ];
  if (p === "ph")
    return [
      { value: s.phMin, label: `Alt ${s.phMin}`, severity: "caution" },
      { value: s.phMax, label: `Üst ${s.phMax}`, severity: "caution" },
    ];
  if (p === "tds" && s.tdsBaseline !== null) {
    const b = s.tdsBaseline;
    return [
      { value: Math.round(b * (1 + s.tdsChangeWarningPercent / 100)), label: `+%${s.tdsChangeWarningPercent}`, severity: "caution" },
      { value: Math.round(b * (1 - s.tdsChangeWarningPercent / 100)), label: `−%${s.tdsChangeWarningPercent}`, severity: "caution" },
    ];
  }
  return [];
}

/** Tek parametreli zaman serisi grafiği. Farklı birimler aynı eksende birleştirilmez. */
export function buildSeriesOption(args: {
  parameter: Parameter;
  points: SeriesPoint[];
  gaps: [number, number][];
  from: number;
  to: number;
  settings: DeviceSettings;
  alerts: readonly AlertRecord[];
  colors: ThemeColors;
  compact?: boolean;
  animate?: boolean;
  showZoom?: boolean;
}): EChartsCoreOption {
  const { parameter, points, gaps, from, to, settings, alerts, colors, compact, animate = true, showZoom = true } = args;
  const meta = PARAMETER_META[parameter];
  const span = to - from;
  const fmtAxis = (t: number) => (span > 36 * 3600_000 ? formatShortDateTime(t) : formatTime(t).slice(0, 5));
  const sevColor = { caution: colors.warn, critical: colors.crit, sensor_error: colors.err, offline: colors.off } as const;

  const alertAreas = alerts
    .filter((a) => (a.parameter === parameter || a.parameter === "connection") && a.startedAt <= to && (a.endedAt ?? to) >= from)
    .map((a) => [
      {
        xAxis: Math.max(a.startedAt, from),
        name: `${SEVERITY_LABEL[a.severity]}`,
        itemStyle: { color: sevColor[a.severity], opacity: 0.13 },
        label: {
          show: !compact && Math.min(a.endedAt ?? to, to) - Math.max(a.startedAt, from) > span * 0.06,
          color: sevColor[a.severity],
          position: "insideTop",
          fontSize: 11,
        },
      },
      { xAxis: Math.min(a.endedAt ?? to, to) },
    ]);
  const gapAreas = gaps
    .filter(([a, b]) => b - a > 0)
    .map(([a, b]) => [
      {
        xAxis: a,
        name: "Veri yok",
        itemStyle: { color: colors.off, opacity: 0.12 },
        label: { show: !compact && b - a > span * 0.04, color: colors.mist, position: "insideBottom", fontSize: 11 },
      },
      { xAxis: b },
    ]);

  const lines = thresholdLines(parameter, settings);
  const data = points.map((p) => [p.t, p.avg === null ? null : Number(p.avg.toFixed(meta.digits + 1))]);
  const errPoints = points.filter((p) => p.err > 0 && p.n === 0);

  return {
    animation: animate,
    animationDuration: 700,
    animationDurationUpdate: 0,
    aria: {
      enabled: true,
      label: { description: `${meta.label} zaman serisi grafiği` },
    },
    grid: { left: compact ? 44 : 56, right: compact ? 12 : 20, top: compact ? 14 : 28, bottom: showZoom ? 64 : 28 },
    tooltip: {
      trigger: "axis",
      backgroundColor: colors.raised,
      borderColor: colors.line,
      textStyle: { color: colors.glacier, fontFamily: "Atkinson Hyperlegible Next Variable, sans-serif" },
      axisPointer: { type: "line", lineStyle: { color: colors.mist, opacity: 0.5 } },
      formatter: (params: unknown) => {
        const arr = params as { value: [number, number | null]; dataIndex: number }[];
        const first = arr[0];
        if (!first) return "";
        const [t, v] = first.value;
        const p = points[first.dataIndex];
        const range =
          p && p.n > 1 && p.min !== null && p.max !== null
            ? `<br/><span style="opacity:.75">Min ${formatNumber(p.min, meta.digits)}, maks ${formatNumber(p.max, meta.digits)} (${p.n} ölçüm)</span>`
            : "";
        const val = v === null ? (p && p.err > 0 ? "Sensör hatası" : "Veri yok") : `<b>${formatNumber(v, meta.digits)}</b> ${meta.unit}`;
        return `${formatShortDateTime(t)}:${formatTime(t).slice(6)} TSİ<br/>${meta.shortLabel}: ${val}${range}`;
      },
    },
    xAxis: {
      type: "time",
      min: from,
      max: to,
      axisLine: { lineStyle: { color: colors.line } },
      axisLabel: { color: colors.mist, formatter: (v: number) => fmtAxis(v), hideOverlap: true },
      splitLine: { show: false },
    },
    yAxis: {
      type: "value",
      scale: true,
      name: compact ? undefined : meta.unit || "pH",
      nameTextStyle: { color: colors.mist, align: "right" },
      axisLabel: { color: colors.mist, formatter: (v: number) => formatNumber(v, parameter === "ph" ? 1 : 0) },
      splitLine: { lineStyle: { color: colors.grid } },
    },
    dataZoom: showZoom
      ? [
          { type: "inside", filterMode: "none", zoomOnMouseWheel: "ctrl", moveOnMouseWheel: false },
          {
            type: "slider",
            height: 22,
            bottom: 10,
            borderColor: colors.line,
            fillerColor: colors.dark ? "rgba(69,211,199,0.12)" : "rgba(11,127,122,0.12)",
            handleStyle: { color: colors.mist },
            textStyle: { color: colors.mist },
            labelFormatter: (v: number) => fmtAxis(v),
            dataBackground: { lineStyle: { color: colors.mist, opacity: 0.4 }, areaStyle: { opacity: 0 } },
          },
        ]
      : [],
    series: [
      {
        type: "line",
        name: meta.shortLabel,
        data,
        connectNulls: false,
        showSymbol: false,
        symbolSize: 5,
        sampling: "lttb",
        lineStyle: { width: 2, color: meta.color },
        itemStyle: { color: meta.color },
        emphasis: { disabled: true },
        markLine: {
          silent: true,
          symbol: "none",
          animation: false,
          data: lines.map((l) => ({
            yAxis: l.value,
            name: l.label,
            lineStyle: { color: l.severity === "critical" ? colors.crit : colors.warn, type: "dashed", width: 1, opacity: 0.75 },
            label: {
              show: !compact,
              formatter: l.label,
              color: l.severity === "critical" ? colors.crit : colors.warn,
              position: "insideEndTop",
              fontSize: 11,
            },
          })),
        },
        markArea: { silent: true, animation: false, data: [...gapAreas, ...alertAreas] },
      },
      ...(errPoints.length
        ? [
            {
              type: "line",
              name: "Sensör hatası",
              data: errPoints.map((p) => [p.t, null]),
              markArea: {
                silent: true,
                data: errPoints.map((p) => [{ xAxis: p.t, itemStyle: { color: colors.err, opacity: 0.18 } }, { xAxis: p.t + 5000 }]),
              },
            },
          ]
        : []),
    ],
  };
}

/** Grafiğin metinsel özeti (ekran okuyucular ve hızlı okuma için). */
export function seriesSummary(parameter: Parameter, points: SeriesPoint[]): string {
  const meta = PARAMETER_META[parameter];
  const vals = points.filter((p) => p.avg !== null);
  if (!vals.length) return `${meta.shortLabel}: bu aralıkta veri yok.`;
  const min = Math.min(...vals.map((p) => p.min ?? p.avg!));
  const max = Math.max(...vals.map((p) => p.max ?? p.avg!));
  const n = vals.reduce((s, p) => s + Math.max(1, p.n), 0);
  const avg = vals.reduce((s, p) => s + p.avg! * Math.max(1, p.n), 0) / n;
  const last = vals.at(-1)!.avg!;
  const u = meta.unit ? ` ${meta.unit}` : "";
  return `${meta.shortLabel}: en düşük ${formatNumber(min, meta.digits)}${u}, en yüksek ${formatNumber(max, meta.digits)}${u}, ortalama ${formatNumber(avg, meta.digits)}${u}, son değer ${formatNumber(last, meta.digits)}${u}.`;
}
