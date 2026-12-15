"use client";

import { useState } from "react";
import { Save, RotateCcw } from "lucide-react";
import {
  DEFAULT_SETTINGS,
  DEMO_SETTINGS,
  THRESHOLD_DISCLAIMER,
  deviceSettingsSchema,
  formatNumber,
  type DeviceSettings,
} from "@bap/shared";
import { store, type Mode } from "@/lib/store";
import { useStore } from "@/lib/hooks";
import { sessionStore } from "@/lib/storage";
import { API_ENABLED } from "@/lib/api";
import { SourceBadge } from "@/components/status";

type Field = { key: keyof DeviceSettings; label: string; unit?: string; step: number; hint?: string; nullable?: boolean };

const GROUPS: { title: string; note: string; fields: Field[] }[] = [
  {
    title: "Sıcaklık",
    note: "Tercih bandının dışı Dikkat, kritik sınırların dışı Kritik alarmıdır.",
    fields: [
      { key: "temperatureMin", label: "Tercih alt sınırı", unit: "°C", step: 0.1 },
      { key: "temperatureMax", label: "Tercih üst sınırı", unit: "°C", step: 0.1 },
      { key: "temperatureCriticalMin", label: "Kritik alt sınır", unit: "°C", step: 0.1 },
      { key: "temperatureCriticalMax", label: "Kritik üst sınır", unit: "°C", step: 0.1 },
      {
        key: "temperatureHysteresis",
        label: "Histerezis",
        unit: "°C",
        step: 0.1,
        hint: "Alarmın kapanması için değerin sınırdan bu kadar içeri dönmesi gerekir",
      },
    ],
  },
  {
    title: "pH",
    note: "Ani pH kaymaları, mutlak değerden daha fazla dikkat gerektirebilir.",
    fields: [
      { key: "phMin", label: "Güvenli alt sınır", step: 0.05 },
      { key: "phMax", label: "Güvenli üst sınır", step: 0.05 },
      { key: "phCriticalMin", label: "Kritik alt sınır", step: 0.05 },
      { key: "phCriticalMax", label: "Kritik üst sınır", step: 0.05 },
      { key: "phHysteresis", label: "Histerezis", step: 0.01 },
    ],
  },
  {
    title: "TDS",
    note: "Evrensel sabit eşik yerine tesisin kendi başlangıç değerine göre yüzde değişim izlenir.",
    fields: [
      {
        key: "tdsBaseline",
        label: "Tesis başlangıç değeri",
        unit: "ppm",
        step: 1,
        nullable: true,
        hint: "Boş bırakılırsa yalnızca ani değişim izlenir",
      },
      { key: "tdsChangeWarningPercent", label: "Dikkat değişimi", unit: "%", step: 1 },
      { key: "tdsChangeCriticalPercent", label: "Kritik değişim", unit: "%", step: 1 },
      { key: "tdsSuddenChangePercent", label: "5 dakikada ani değişim", unit: "%", step: 1 },
      { key: "tdsHysteresisPercent", label: "Histerezis", unit: "%", step: 0.5 },
    ],
  },
  {
    title: "Bağlantı ve alarm zamanlaması",
    note: "Son veri bu sürelerden eskiyse panel durumu Gecikmeli ve Çevrimdışı olarak değişir.",
    fields: [
      { key: "staleAfterSeconds", label: "Gecikmeli sayılma", unit: "sn", step: 1 },
      { key: "offlineAfterSeconds", label: "Çevrimdışı sayılma", unit: "sn", step: 1 },
      { key: "alarmPersistSeconds", label: "Alarm için ihlal süresi", unit: "sn", step: 5 },
      { key: "alarmClearSeconds", label: "Kapanma için normal süre", unit: "sn", step: 5 },
    ],
  },
];

export function SettingsView() {
  const settings = useStore((s) => s.settings);
  const source = useStore((s) => s.source);
  const mode = useStore((s) => s.mode);
  const readings = useStore((s) => s.readings);
  const toDraft = (x: DeviceSettings) => Object.fromEntries(Object.entries(x).map(([k, v]) => [k, v === null ? "" : String(v)]));
  const [draft, setDraft] = useState<Record<string, string>>(() => toDraft(settings));
  const [draftFor, setDraftFor] = useState(settings);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [token, setToken] = useState(() => sessionStore.get("bap.adminToken") ?? "");
  const [status, setStatus] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [saving, setSaving] = useState(false);

  // Sunucudan/depodan yeni ayar gelince form yenilenir (render sırasında türetilmiş durum)
  if (draftFor !== settings) {
    setDraftFor(settings);
    setDraft(toDraft(settings));
  }

  const parseDraft = (): DeviceSettings | null => {
    const obj: Record<string, number | null> = {};
    const errs: Record<string, string> = {};
    for (const g of GROUPS)
      for (const f of g.fields) {
        const raw = (draft[f.key] ?? "").replace(",", ".").trim();
        if (raw === "" && f.nullable) obj[f.key] = null;
        else if (raw === "" || Number.isNaN(Number(raw))) errs[f.key] = "Sayı girin";
        else obj[f.key] = Number(raw);
      }
    const res = deviceSettingsSchema.safeParse(obj);
    if (!res.success) for (const i of res.error.issues) errs[String(i.path[0])] ??= i.message;
    setErrors(errs);
    return Object.keys(errs).length || !res.success ? null : res.data;
  };

  const save = async () => {
    setStatus(null);
    const parsed = parseDraft();
    if (!parsed) {
      setStatus({ kind: "error", text: "Kaydedilmedi. İşaretli alanları düzeltin." });
      return;
    }
    setSaving(true);
    try {
      if (token) sessionStore.set("bap.adminToken", token);
      await store.saveSettings(parsed, token || null);
      setStatus({
        kind: "ok",
        text: source === "demo" ? "Eşikler kaydedildi (yalnızca bu tarayıcıda, demo için)." : "Eşikler sunucuya kaydedildi.",
      });
    } catch (e) {
      setStatus({ kind: "error", text: e instanceof Error ? e.message : "Kaydedilemedi" });
    } finally {
      setSaving(false);
    }
  };

  const baselineFromRecent = () => {
    const cutoff = (readings.at(-1)?.t ?? 0) - 30 * 60_000;
    const vals = readings.filter((r) => r.t >= cutoff && r.tdsPpm !== null).map((r) => r.tdsPpm!);
    if (vals.length < 10) {
      setStatus({ kind: "error", text: "Başlangıç değeri için son 30 dakikada yeterli TDS ölçümü yok." });
      return;
    }
    const sorted = [...vals].sort((a, b) => a - b);
    const median = sorted[Math.floor(sorted.length / 2)]!;
    setDraft((d) => ({ ...d, tdsBaseline: String(Math.round(median)) }));
    setStatus({ kind: "ok", text: `Son 30 dakikanın medyanı (${formatNumber(median, 0)} ppm) forma yazıldı. Kaydetmeyi unutmayın.` });
  };

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-5 px-4 py-6 sm:px-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold">Eşik ve cihaz ayarları</h1>
          <p className="mt-1 max-w-[64ch] text-mist">
            Varsayılan değerler bilgi amaçlı başlangıç referanslarıdır, kesin biyolojik sınır değildir.
          </p>
        </div>
        <SourceBadge />
      </header>

      <p
        className="rounded-[var(--radius-card)] border border-warn/50 bg-[color-mix(in_oklab,var(--c-warn)_9%,transparent)] p-4 text-glacier"
        role="note"
        data-testid="threshold-disclaimer"
      >
        {THRESHOLD_DISCLAIMER}
      </p>

      <section className="surface p-4 sm:p-5" aria-labelledby="source-title">
        <h2 id="source-title" className="text-lg font-semibold">
          Veri kaynağı
        </h2>
        <p className="mt-1 text-sm text-mist">
          Otomatik modda sunucuda gerçek cihaz verisi varsa o gösterilir, yoksa açıkça etiketlenmiş demo veri gösterilir.
        </p>
        <div className="segmented mt-3" role="group" aria-label="Veri kaynağı">
          {(
            [
              ["auto", "Otomatik"],
              ["real", "Yalnızca gerçek"],
              ["demo", "Yalnızca demo"],
            ] as [Mode, string][]
          ).map(([m, l]) => (
            <button
              key={m}
              type="button"
              aria-pressed={mode === m}
              onClick={() => store.setMode(m)}
              disabled={m === "real" && !API_ENABLED}
              data-testid={`mode-${m}`}
            >
              {l}
            </button>
          ))}
        </div>
        {!API_ENABLED && (
          <p className="mt-2 text-sm text-mist">Sunucu adresi (NEXT_PUBLIC_API_URL) tanımlı olmadığı için yalnızca demo kullanılabilir.</p>
        )}
      </section>

      <form
        className="flex flex-col gap-5"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
        noValidate
      >
        {GROUPS.map((g) => (
          <fieldset key={g.title} className="surface p-4 sm:p-5">
            <legend className="sr-only">{g.title}</legend>
            <div className="mb-4 flex flex-wrap items-start justify-between gap-2">
              <div>
                <h2 className="text-lg font-semibold">{g.title}</h2>
                <p className="text-sm text-mist">{g.note}</p>
              </div>
              {g.title === "TDS" && (
                <button type="button" className="btn btn-ghost !min-h-9 !text-sm" onClick={baselineFromRecent}>
                  Son 30 dakikadan başlangıç al
                </button>
              )}
            </div>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {g.fields.map((f) => {
                const id = `s-${f.key}`;
                const err = errors[f.key];
                return (
                  <div key={f.key} className="flex flex-col gap-1">
                    <label htmlFor={id} className="text-sm font-semibold">
                      {f.label} {f.unit && <span className="font-normal text-mist">({f.unit})</span>}
                    </label>
                    <input
                      id={id}
                      inputMode="decimal"
                      className="field num"
                      value={draft[f.key] ?? ""}
                      onChange={(e) => setDraft((d) => ({ ...d, [f.key]: e.target.value }))}
                      aria-invalid={err ? true : undefined}
                      aria-describedby={err ? `${id}-err` : f.hint ? `${id}-hint` : undefined}
                      placeholder={f.nullable ? "Tanımsız" : undefined}
                    />
                    {err ? (
                      <p id={`${id}-err`} className="text-xs text-crit">
                        {err}
                      </p>
                    ) : f.hint ? (
                      <p id={`${id}-hint`} className="text-xs text-mist">
                        {f.hint}
                      </p>
                    ) : null}
                  </div>
                );
              })}
            </div>
          </fieldset>
        ))}

        <section className="surface flex flex-col gap-4 p-4 sm:p-5" aria-label="Kaydet">
          {source === "real" && (
            <div className="flex max-w-md flex-col gap-1">
              <label htmlFor="admin-token" className="text-sm font-semibold">
                Yönetici anahtarı
              </label>
              <input
                id="admin-token"
                type="password"
                autoComplete="current-password"
                className="field"
                value={token}
                onChange={(e) => setToken(e.target.value)}
              />
              <p className="text-xs text-mist">Sunucudaki ADMIN_TOKEN değeri. Yalnızca bu sekme açıkken tarayıcıda tutulur.</p>
            </div>
          )}
          <div className="flex flex-wrap gap-3">
            <button type="submit" className="btn btn-primary" disabled={saving} data-testid="save-settings">
              <Save className="size-4" aria-hidden />
              {saving ? "Kaydediliyor" : "Eşikleri kaydet"}
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => {
                const d = source === "demo" ? DEMO_SETTINGS : { ...DEFAULT_SETTINGS, tdsBaseline: settings.tdsBaseline };
                setDraft(toDraft(d));
                setErrors({});
              }}
            >
              <RotateCcw className="size-4" aria-hidden />
              Varsayılanları forma yükle
            </button>
          </div>
          {status && (
            <p
              role={status.kind === "error" ? "alert" : "status"}
              className={status.kind === "error" ? "text-crit" : "text-ok"}
              data-testid="settings-status"
            >
              {status.text}
            </p>
          )}
        </section>
      </form>
    </div>
  );
}
