/**
 * TEST AMAÇLI CİHAZ SİMÜLATÖRÜ
 * Gerçek ESP32 bağlı değilken uçtan uca akışı (HTTP/MQTT → sunucu → veritabanı → panel) denemek için,
 * ESP32 firmware'inin göndereceği payload'ın aynısını gönderir.
 * Simülatör verisi veritabanına GERÇEK cihaz verisi gibi yazılır; bu yüzden yalnızca yerel/test
 * veritabanında ve "SIM-" önekli bir cihaz kimliğiyle kullanın.
 *
 * Kullanım:
 *   npm run simulate -- --device SIM-TRT-001 --key <anahtar> [--url http://localhost:4000] [--interval 5]
 *   npm run simulate -- --mqtt mqtts://broker:8883 --user u --pass p --device SIM-TRT-001
 *   --hot           sıcaklığı 18.5 °C'ye çıkarır (alarm senaryosu)
 *   --count 20      20 ölçümden sonra durur (bağlantı kesintisi senaryosu)
 */
import mqtt from "mqtt";
import { demoReading, mqttTopicFor } from "@bap/shared";

function arg(name: string, def?: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  if (i === -1) return def;
  const v = process.argv[i + 1];
  return v && !v.startsWith("--") ? v : "true";
}

const device = arg("device", process.env.SIM_DEVICE_ID ?? "SIM-TRT-001")!;
const key = arg("key", process.env.SIM_DEVICE_KEY);
const url = (arg("url", process.env.SIM_API_URL ?? "http://localhost:4000") ?? "").replace(/\/$/, "");
const mqttUrl = arg("mqtt");
const interval = Number(arg("interval", "5")) * 1000;
const count = arg("count") ? Number(arg("count")) : Infinity;
const hot = arg("hot") === "true";

let seq = 0;
function build(now: number) {
  const d = demoReading(now) ?? demoReading(now - 60_000)!;
  return {
    deviceId: device,
    timestamp: new Date(now).toISOString(),
    temperatureC: hot ? 18.5 : d.temperatureC,
    ph: d.ph,
    tdsPpm: d.tdsPpm,
    ecUsCm: d.ecUsCm,
    rssi: d.rssi,
    batteryV: null,
    sequence: seq++,
    firmwareVersion: "sim-1.0.0",
    sensorStatus: { temperature: "ok", ph: "ok", tds: "ok", ec: "ok" },
  };
}

async function main() {
  const client = mqttUrl ? await mqtt.connectAsync(mqttUrl, { username: arg("user"), password: arg("pass") }) : null;
  if (!client && !key) {
    console.error("HTTP modu için --key (veya SIM_DEVICE_KEY) gerekli");
    process.exit(1);
  }
  console.info(`Simülatör: ${device} → ${client ? mqttUrl : url} (her ${interval / 1000} sn)`);
  let sent = 0;
  const tick = async () => {
    const body = build(Date.now());
    try {
      if (client) {
        await client.publishAsync(mqttTopicFor(device), JSON.stringify(body), { qos: 1 });
        console.info(`MQTT → ${body.timestamp} ${body.temperatureC} °C`);
      } else {
        const res = await fetch(`${url}/api/v1/telemetry`, {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-Device-Key": key! },
          body: JSON.stringify(body),
        });
        console.info(`HTTP ${res.status} ← ${body.timestamp} ${body.temperatureC} °C`);
      }
    } catch (e) {
      console.error("Gönderilemedi:", e instanceof Error ? e.message : e);
    }
    if (++sent >= count) {
      console.info("Belirtilen sayıya ulaşıldı; simülatör durdu (bağlantı kesintisi).");
      await client?.endAsync();
      process.exit(0);
    }
  };
  await tick();
  setInterval(() => void tick(), interval);
}

void main();
