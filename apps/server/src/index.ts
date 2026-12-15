import { loadConfig } from "./config";
import { openDatabase } from "./db/client";
import { buildApp } from "./app";
import { startMqtt, type MqttStatus } from "./mqtt";

/**
 * Sürekli çalışan arka uç: HTTP API + SSE + MQTT abonesi + bağlantı denetçisi.
 * Serverless ortamda çalıştırılmamalıdır (uzun ömürlü MQTT bağlantısı gerekir).
 */
async function main() {
  const config = loadConfig();
  const db = await openDatabase({ url: config.databaseUrl, ssl: config.databaseSsl, pgliteDir: config.pgliteDir });
  let mqttStatus: MqttStatus = { state: "disabled", lastError: null, received: 0 };
  const { app, ingest } = await buildApp({ config, db, mqttStatus: () => mqttStatus });

  if (db.kind === "pglite") app.log.warn("DATABASE_URL tanımlı değil: yerel gömülü PGlite kullanılıyor (yalnızca geliştirme için).");
  if (!config.adminToken) app.log.warn("ADMIN_TOKEN tanımlı değil: eşik değiştirme ve alarm onayı kapalı.");
  if (config.deviceKeys.size === 0) app.log.warn("DEVICE_KEYS boş: hiçbir cihazdan veri kabul edilmeyecek.");

  let mqtt: ReturnType<typeof startMqtt> | null = null;
  if (config.mqtt) {
    if (!config.mqtt.url.startsWith("mqtts://") && !config.mqtt.url.startsWith("wss://"))
      app.log.warn("MQTT bağlantısı TLS değil. Üretimde mqtts:// kullanın.");
    mqtt = startMqtt(config.mqtt, ingest, app.log);
    mqttStatus = mqtt.status;
  }

  const monitor = setInterval(() => {
    ingest.checkConnections().catch((err: Error) => app.log.error({ err: err.message }, "Bağlantı denetimi hatası"));
  }, 5000);

  await app.listen({ host: config.host, port: config.port });

  const shutdown = async (signal: string) => {
    app.log.info({ signal }, "Kapatılıyor");
    clearInterval(monitor);
    await mqtt?.stop();
    await app.close();
    await db.close();
    process.exit(0);
  };
  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));
}

main().catch((err) => {
  console.error("Sunucu başlatılamadı:", err instanceof Error ? err.message : err);
  process.exit(1);
});
