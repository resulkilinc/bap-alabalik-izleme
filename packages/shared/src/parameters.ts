import type { Parameter } from "./telemetry";

export interface ParameterMeta {
  key: Parameter;
  label: string;
  shortLabel: string;
  unit: string;
  digits: number;
  /** Grafik çizgisi rengi (koyu zemin üzerinde AA kontrast) */
  color: string;
  description: string;
}

export const PARAMETER_META: Record<Parameter, ParameterMeta> = {
  temperature: {
    key: "temperature",
    label: "Su sıcaklığı",
    shortLabel: "Sıcaklık",
    unit: "°C",
    digits: 1,
    color: "#5BC8E8",
    description: "Alabalık soğuk su türüdür. Sıcaklık arttıkça suyun tutabildiği oksijen azalır, balığın metabolizması ve stresi artar.",
  },
  ph: {
    key: "ph",
    label: "pH",
    shortLabel: "pH",
    unit: "",
    digits: 2,
    color: "#7FE0B8",
    description:
      "Suyun asitlik/bazlık dengesidir. Ani pH kaymaları solungaç dokusunu etkiler ve amonyağın zehirli formunun oranını değiştirir.",
  },
  tds: {
    key: "tds",
    label: "Toplam çözünmüş katı (TDS)",
    shortLabel: "TDS",
    unit: "ppm",
    digits: 0,
    color: "#E7B86A",
    description:
      "Sudaki çözünmüş iyonların toplamının iletkenlikten tahminidir. Tek başına kirlilik veya hastalık teşhisi değildir; tesisin kendi başlangıç değerine göre değişimi önemlidir.",
  },
  ec: {
    key: "ec",
    label: "Elektriksel iletkenlik (EC)",
    shortLabel: "EC",
    unit: "µS/cm",
    digits: 0,
    color: "#B9A6F2",
    description: "Suyun elektrik iletme yeteneğidir. TDS ile ilişkilidir ama aynı büyüklük değildir; birim ve dönüşüm katsayısı farklıdır.",
  },
};

export const PRIMARY_PARAMETERS = ["temperature", "ph", "tds"] as const satisfies readonly Parameter[];
export type PrimaryParameter = (typeof PRIMARY_PARAMETERS)[number];
