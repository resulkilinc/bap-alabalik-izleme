import { z } from "zod";
import { DEVICE_ID_PATTERN } from "@bap/shared";

/**
 * Ortam değişkenleri. Gizli bilgiler (cihaz anahtarları, yönetici anahtarı, MQTT parolası)
 * yalnızca sunucu ortamında tutulur; Git'e eklenmez, istemciye gönderilmez.
 */
const bool = z
  .string()
  .optional()
  .transform((v) => v === "1" || v?.toLowerCase() === "true");

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  HOST: z.string().default("0.0.0.0"),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  /** postgres://... Boşsa yerel gömülü PostgreSQL (PGlite) kullanılır — yalnızca geliştirme/test için. */
  DATABASE_URL: z.string().optional(),
  DATABASE_SSL: bool,
  PGLITE_DIR: z.string().default("./data/pglite"),
  /** Virgülle ayrılmış izinli web kökenleri (ör. https://alabalik.example.com) */
  CORS_ORIGINS: z.string().default("http://localhost:3000"),
  /** "TRT-KM-001:uzun-rastgele-anahtar,TRT-KM-002:..." */
  DEVICE_KEYS: z.string().default(""),
  /** Ayar değiştirme ve alarm onayı için. Üretimde en az 24 karakter zorunlu. */
  ADMIN_TOKEN: z.string().optional(),
  MQTT_URL: z.string().optional(),
  MQTT_USERNAME: z.string().optional(),
  MQTT_PASSWORD: z.string().optional(),
  MQTT_CA_FILE: z.string().optional(),
  MQTT_TOPIC: z.string().default("bap/trout/+/telemetry"),
  MQTT_REJECT_UNAUTHORIZED: z
    .string()
    .optional()
    .transform((v) => v !== "0" && v?.toLowerCase() !== "false"),
  /** Cihaz başına dakikada kabul edilen en fazla ölçüm (5 sn aralık = 12/dk) */
  INGEST_RATE_PER_MIN: z.coerce.number().int().min(1).max(6000).default(120),
  TRUST_PROXY: bool,
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]).default("info"),
});

export interface AppConfig {
  env: "development" | "production" | "test";
  host: string;
  port: number;
  databaseUrl: string | undefined;
  databaseSsl: boolean;
  pgliteDir: string;
  corsOrigins: string[];
  deviceKeys: Map<string, string>;
  adminToken: string | undefined;
  mqtt: {
    url: string;
    username?: string;
    password?: string;
    caFile?: string;
    topic: string;
    rejectUnauthorized: boolean;
  } | null;
  ingestRatePerMin: number;
  trustProxy: boolean;
  logLevel: string;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const e = envSchema.parse(env);
  const deviceKeys = new Map<string, string>();
  for (const pair of e.DEVICE_KEYS.split(",")
    .map((s) => s.trim())
    .filter(Boolean)) {
    const idx = pair.indexOf(":");
    const id = pair.slice(0, idx).trim();
    const key = pair.slice(idx + 1).trim();
    if (idx < 1 || !DEVICE_ID_PATTERN.test(id)) throw new Error(`DEVICE_KEYS: geçersiz cihaz kimliği "${id}"`);
    if (key.length < 16) throw new Error(`DEVICE_KEYS: ${id} için anahtar en az 16 karakter olmalı`);
    deviceKeys.set(id, key);
  }
  if (e.NODE_ENV === "production") {
    if (!e.DATABASE_URL) throw new Error("Üretimde DATABASE_URL zorunludur");
    if (!e.ADMIN_TOKEN || e.ADMIN_TOKEN.length < 24) throw new Error("Üretimde ADMIN_TOKEN en az 24 karakter olmalıdır");
    if (e.MQTT_URL && !e.MQTT_URL.startsWith("mqtts://") && !e.MQTT_URL.startsWith("wss://"))
      throw new Error("Üretimde MQTT bağlantısı TLS (mqtts:// veya wss://) olmalıdır");
  }
  if (e.ADMIN_TOKEN && e.ADMIN_TOKEN.length < 16) throw new Error("ADMIN_TOKEN en az 16 karakter olmalıdır");

  return {
    env: e.NODE_ENV,
    host: e.HOST,
    port: e.PORT,
    databaseUrl: e.DATABASE_URL || undefined,
    databaseSsl: e.DATABASE_SSL,
    pgliteDir: e.PGLITE_DIR,
    corsOrigins: e.CORS_ORIGINS.split(",")
      .map((s) => s.trim())
      .filter(Boolean),
    deviceKeys,
    adminToken: e.ADMIN_TOKEN || undefined,
    mqtt: e.MQTT_URL
      ? {
          url: e.MQTT_URL,
          username: e.MQTT_USERNAME,
          password: e.MQTT_PASSWORD,
          caFile: e.MQTT_CA_FILE,
          topic: e.MQTT_TOPIC,
          rejectUnauthorized: e.MQTT_REJECT_UNAUTHORIZED,
        }
      : null,
    ingestRatePerMin: e.INGEST_RATE_PER_MIN,
    trustProxy: e.TRUST_PROXY,
    logLevel: e.LOG_LEVEL,
  };
}
