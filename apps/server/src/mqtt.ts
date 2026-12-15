import { readFileSync } from "node:fs";
import mqtt, { type MqttClient } from "mqtt";
import { deviceIdFromTopic } from "@bap/shared";
import type { AppConfig } from "./config";
import type { IngestService } from "./ingest";

export interface MqttStatus {
  state: "disabled" | "connecting" | "connected" | "reconnecting" | "error";
  lastError: string | null;
  received: number;
}

interface Logger {
  info: (o: object | string, m?: string) => void;
  warn: (o: object | string, m?: string) => void;
  error: (o: object | string, m?: string) => void;
}

/**
 * MQTT abonesi (sürekli çalışan servis içinde). Tarayıcı MQTT'ye hiç bağlanmaz;
 * kimlik bilgileri yalnızca burada kullanılır. TLS (mqtts://) desteklenir.
 * Bağlantı koparsa üstel bekleme ile yeniden bağlanır.
 */
export function startMqtt(
  cfg: NonNullable<AppConfig["mqtt"]>,
  ingest: IngestService,
  log: Logger,
): { client: MqttClient; status: MqttStatus; stop: () => Promise<void> } {
  const status: MqttStatus = { state: "connecting", lastError: null, received: 0 };
  let attempt = 0;
  const client = mqtt.connect(cfg.url, {
    username: cfg.username,
    password: cfg.password,
    ca: cfg.caFile ? readFileSync(cfg.caFile) : undefined,
    rejectUnauthorized: cfg.rejectUnauthorized,
    clientId: `bap-ingest-${process.pid}-${Math.random().toString(16).slice(2, 8)}`,
    clean: false,
    reconnectPeriod: 2000,
    connectTimeout: 15_000,
    keepalive: 30,
  });

  client.on("connect", () => {
    attempt = 0;
    status.state = "connected";
    status.lastError = null;
    client.options.reconnectPeriod = 2000;
    client.subscribe(cfg.topic, { qos: 1 }, (err) => {
      if (err) log.error({ err: err.message }, "MQTT abonelik hatası");
      else log.info({ topic: cfg.topic }, "MQTT aboneliği başladı");
    });
  });
  client.on("reconnect", () => {
    attempt++;
    status.state = "reconnecting";
    // Üstel bekleme: 2 sn → en fazla 60 sn
    client.options.reconnectPeriod = Math.min(60_000, 2000 * 2 ** Math.min(attempt, 5));
  });
  client.on("error", (err) => {
    status.state = "error";
    status.lastError = err.message;
    log.warn({ err: err.message }, "MQTT bağlantı hatası");
  });
  client.on("close", () => {
    if (status.state === "connected") status.state = "reconnecting";
  });

  client.on("message", (topic, payload) => {
    status.received++;
    const topicDeviceId = deviceIdFromTopic(topic);
    if (!topicDeviceId) {
      log.warn({ topic }, "Tanınmayan MQTT topic'i yok sayıldı");
      return;
    }
    if (payload.length > 4096) {
      log.warn({ topic, bytes: payload.length }, "MQTT mesajı çok büyük, reddedildi");
      return;
    }
    const text = payload.toString("utf8");
    let raw: unknown;
    try {
      raw = JSON.parse(text);
    } catch {
      raw = text;
    }
    ingest
      .ingest(raw, "mqtt", { topicDeviceId, rawText: text })
      .then((r) => {
        if (r.status !== "stored" && r.status !== "duplicate") log.warn({ topic, result: r.status }, "MQTT mesajı işlenmedi");
      })
      .catch((err: Error) => log.error({ err: err.message }, "MQTT mesajı işlenirken hata"));
  });

  return {
    client,
    status,
    stop: () => new Promise<void>((resolve) => client.end(false, {}, () => resolve())),
  };
}
