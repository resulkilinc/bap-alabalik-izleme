import { z } from "zod";

/**
 * Tesis/cihaz bazlı eşik ayarları.
 *
 * ÖNEMLİ: Varsayılan değerler literatürden alınmış BAŞLANGIÇ referanslarıdır, kesin biyolojik sınır değildir.
 * Eşikler tesis, su kaynağı, stok yoğunluğu ve uzman değerlendirmesine göre düzenlenmelidir.
 */
export const deviceSettingsSchema = z
  .object({
    /** Tercih bandı: dışına çıkınca “Dikkat” */
    temperatureMin: z.number().min(-5).max(40),
    temperatureMax: z.number().min(-5).max(40),
    /** Bu sınırların dışı “Kritik” */
    temperatureCriticalMin: z.number().min(-5).max(40),
    temperatureCriticalMax: z.number().min(-5).max(40),
    temperatureHysteresis: z.number().min(0).max(5),

    phMin: z.number().min(0).max(14),
    phMax: z.number().min(0).max(14),
    phCriticalMin: z.number().min(0).max(14),
    phCriticalMax: z.number().min(0).max(14),
    phHysteresis: z.number().min(0).max(2),

    /** Tesis başlangıç TDS değeri (ppm). null → yalnızca ani değişim izlenir. */
    tdsBaseline: z.number().min(1).max(5000).nullable(),
    /** Başlangıca göre ± yüzde değişim → Dikkat */
    tdsChangeWarningPercent: z.number().min(1).max(500),
    /** Başlangıca göre ± yüzde değişim → Kritik */
    tdsChangeCriticalPercent: z.number().min(1).max(1000),
    /** 5 dakika içinde bu yüzdeden fazla değişim → “ani değişim” Dikkat */
    tdsSuddenChangePercent: z.number().min(1).max(500),
    tdsHysteresisPercent: z.number().min(0).max(50),

    /** Son veri bu süreden eskiyse “Gecikmeli” (saniye) */
    staleAfterSeconds: z.number().int().min(5).max(3600),
    /** Son veri bu süreden eskiyse “Çevrimdışı” (saniye) */
    offlineAfterSeconds: z.number().int().min(10).max(86400),

    /** İhlal bu süre boyunca devam ederse alarm üretilir (tek ölçümlük sıçrama alarm üretmez) */
    alarmPersistSeconds: z.number().int().min(0).max(3600),
    /** Değer bu süre boyunca normal kalırsa alarm kapanır */
    alarmClearSeconds: z.number().int().min(0).max(3600),
  })
  .strict()
  .superRefine((s, ctx) => {
    const chk = (cond: boolean, path: string, message: string) => {
      if (!cond) ctx.addIssue({ code: "custom", path: [path], message });
    };
    chk(s.temperatureMin < s.temperatureMax, "temperatureMax", "Üst sınır alt sınırdan büyük olmalı");
    chk(
      s.temperatureCriticalMin <= s.temperatureMin,
      "temperatureCriticalMin",
      "Kritik alt sınır, tercih alt sınırından küçük/eşit olmalı",
    );
    chk(
      s.temperatureCriticalMax >= s.temperatureMax,
      "temperatureCriticalMax",
      "Kritik üst sınır, tercih üst sınırından büyük/eşit olmalı",
    );
    chk(s.phMin < s.phMax, "phMax", "Üst sınır alt sınırdan büyük olmalı");
    chk(s.phCriticalMin <= s.phMin, "phCriticalMin", "Kritik alt sınır, güvenli alt sınırdan küçük/eşit olmalı");
    chk(s.phCriticalMax >= s.phMax, "phCriticalMax", "Kritik üst sınır, güvenli üst sınırdan büyük/eşit olmalı");
    chk(
      s.tdsChangeCriticalPercent >= s.tdsChangeWarningPercent,
      "tdsChangeCriticalPercent",
      "Kritik yüzde, dikkat yüzdesinden büyük/eşit olmalı",
    );
    chk(s.offlineAfterSeconds > s.staleAfterSeconds, "offlineAfterSeconds", "Çevrimdışı süresi, gecikmeli süresinden uzun olmalı");
  });

export type DeviceSettings = z.infer<typeof deviceSettingsSchema>;

export const DEFAULT_SETTINGS: DeviceSettings = {
  temperatureMin: 9,
  temperatureMax: 17,
  temperatureCriticalMin: 6,
  temperatureCriticalMax: 20,
  temperatureHysteresis: 0.3,

  phMin: 6.5,
  phMax: 8.0,
  phCriticalMin: 6.0,
  phCriticalMax: 8.5,
  phHysteresis: 0.1,

  tdsBaseline: null,
  tdsChangeWarningPercent: 15,
  tdsChangeCriticalPercent: 30,
  tdsSuddenChangePercent: 10,
  tdsHysteresisPercent: 2,

  staleAfterSeconds: 30,
  offlineAfterSeconds: 120,

  alarmPersistSeconds: 60,
  alarmClearSeconds: 60,
};

export const THRESHOLD_DISCLAIMER = "Eşikler tesis, su kaynağı, stok yoğunluğu ve uzman değerlendirmesine göre düzenlenmelidir.";
