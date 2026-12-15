import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer as createTlsServer, type Server as TlsServer } from "node:tls";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import mqtt from "mqtt";
import { Aedes } from "aedes";
import { DEFAULT_SETTINGS } from "@bap/shared";
import { buildApp, type BuiltApp } from "../src/app";
import { loadConfig } from "../src/config";
import { openDatabase, type DbHandle } from "../src/db/client";
import { startMqtt } from "../src/mqtt";

const KEY_A = "test-key-aaaaaaaaaaaaaaaa";
const KEY_B = "test-key-bbbbbbbbbbbbbbbb";
const ADMIN = "admin-token-0123456789abcdef";
const DEV_A = "TRT-KM-001";
const DEV_B = "TRT-KM-002";

const backends: { name: string; url?: string }[] = [{ name: "PGlite (gömülü)" }];
if (process.env.TEST_DATABASE_URL) backends.push({ name: "PostgreSQL", url: process.env.TEST_DATABASE_URL });

function payload(t: number, over: Record<string, unknown> = {}) {
  return {
    deviceId: DEV_A,
    timestamp: new Date(t).toISOString(),
    temperatureC: 14.8,
    ph: 7.24,
    tdsPpm: 186,
    ecUsCm: 372,
    rssi: -61,
    batteryV: null,
    sequence: Math.floor(t / 1000) % 1_000_000,
    sensorStatus: { temperature: "ok", ph: "ok", tds: "ok", ec: "ok" },
    ...over,
  };
}

describe.each(backends)("API ve veri alma — $name", ({ url }) => {
  let db: DbHandle;
  let built: BuiltApp;
  let base: string;

  beforeAll(async () => {
    db = await openDatabase({ url, inMemory: true });
    if (url) await db.query("TRUNCATE devices, telemetry, alerts, calibrations, settings, rejected_payloads CASCADE");
    const config = loadConfig({
      NODE_ENV: "test",
      DEVICE_KEYS: `${DEV_A}:${KEY_A},${DEV_B}:${KEY_B}`,
      ADMIN_TOKEN: ADMIN,
      CORS_ORIGINS: "http://localhost:3000",
      LOG_LEVEL: "silent",
      INGEST_RATE_PER_MIN: "600",
    });
    built = await buildApp({ config, db });
    await built.app.listen({ port: 0, host: "127.0.0.1" });
    base = `http://127.0.0.1:${(built.app.server.address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    await built.app.close();
    await db.close();
  });

  const post = (body: unknown, key: string | null = KEY_A) =>
    built.app.inject({ method: "POST", url: "/api/v1/telemetry", headers: key ? { "x-device-key": key } : {}, payload: body as object });

  it("geçerli telemetriyi kaydeder (201) ve cihazı otomatik kaydeder", async () => {
    const t = Date.now() - 60_000;
    const res = await post(payload(t));
    expect(res.statusCode).toBe(201);
    const rows = await db.query<{ n: number }>("SELECT count(*)::int AS n FROM telemetry");
    expect(rows[0]!.n).toBe(1);
    const dev = await built.app.inject({ url: "/api/v1/devices" });
    expect(dev.json().devices[0].deviceCode).toBe(DEV_A);
    expect(dev.json().devices[0].lastSeenAt).toBe(t);
  });

  it("aynı zaman damgası veya sıra numarası tekrar gelirse yinelenen kayıt oluşturmaz", async () => {
    const t = Date.now() - 50_000;
    expect((await post(payload(t, { sequence: 777 }))).statusCode).toBe(201);
    const again = await post(payload(t, { sequence: 777 }));
    expect(again.statusCode).toBe(200);
    expect(again.json().duplicate).toBe(true);
    // Aynı sıra no, cihaz yeniden gönderirken zamanı 2 sn farklı damgalamış
    const resend = await post(payload(t + 2000, { sequence: 777 }));
    expect(resend.json().duplicate).toBe(true);
    const rows = await db.query<{ n: number }>("SELECT count(*)::int AS n FROM telemetry WHERE sequence = 777");
    expect(rows[0]!.n).toBe(1);
  });

  it("cihaz anahtarı yoksa 401, başka cihazın anahtarıyla 403 döner", async () => {
    expect((await post(payload(Date.now()), null)).statusCode).toBe(401);
    expect((await post(payload(Date.now()), "yanlis-anahtar-123456789")).statusCode).toBe(401);
    expect((await post(payload(Date.now()), KEY_B)).statusCode).toBe(403);
  });

  it("geçersiz veya fiziksel olarak anlamsız veriyi reddeder ve ayrı günlüğe yazar", async () => {
    const r1 = await post(payload(Date.now(), { ph: 15.3 }));
    expect(r1.statusCode).toBe(422);
    expect(r1.json().details.join(" ")).toContain("ph");
    const r2 = await post(payload(Date.now(), { temperatureC: "NaN" }));
    expect(r2.statusCode).toBe(422);
    const r3 = await built.app.inject({
      method: "POST",
      url: "/api/v1/telemetry",
      headers: { "x-device-key": KEY_A, "content-type": "application/json" },
      payload: '{"deviceId": NaN}',
    });
    expect(r3.statusCode).toBe(400);
    const logged = await db.query<{ n: number }>("SELECT count(*)::int AS n FROM rejected_payloads");
    expect(logged[0]!.n).toBeGreaterThanOrEqual(2);
  });

  it("null sensör değerini kabul eder, sensör hatası olarak işaretler", async () => {
    const res = await post(payload(Date.now() - 40_000, { ph: null, sensorStatus: { ph: "error" } }));
    expect(res.statusCode).toBe(201);
    const recent = await built.app.inject({ url: `/api/v1/devices/${DEV_A}/recent?minutes=5` });
    const last = recent.json().readings.at(-1);
    expect(last.ph).toBeNull();
    expect(last.sensorStatus.ph).toBe("error");
  });

  it("yeni veriyi SSE ile 1 saniyeden kısa sürede yayınlar", async () => {
    const ctrl = new AbortController();
    const res = await fetch(`${base}/api/v1/stream?device=${DEV_A}`, { signal: ctrl.signal, headers: { Origin: "http://localhost:3000" } });
    expect(res.headers.get("content-type")).toContain("text/event-stream");
    expect(res.headers.get("access-control-allow-origin")).toBe("http://localhost:3000");
    const reader = res.body!.getReader();
    const dec = new TextDecoder();
    await reader.read(); // “bağlandı”
    const t0 = performance.now();
    const sent = post(payload(Date.now() - 1000, { temperatureC: 13.3 }));
    let buf = "";
    while (!buf.includes("event: telemetry")) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += dec.decode(value);
    }
    const latency = performance.now() - t0;
    await sent;
    ctrl.abort();
    expect(buf).toContain('"temperatureC":13.3');
    expect(latency).toBeLessThan(1000);
  });

  it("süren eşik ihlalinde alarm üretir, normale dönünce kapatır", async () => {
    // Geçmişe dönük ama sıralı 5 sn'lik ölçümler: 90 sn 18.5 °C, sonra 90 sn 14 °C
    // (Ayrı cihaz: alarm motoru yalnızca zaman sırasında yeni gelen ölçümlerle ilerler)
    const start = Date.now() - 30 * 60_000;
    for (let i = 0; i < 36; i++) {
      const temp = i < 18 ? 18.5 : 14;
      const r = await post(payload(start + i * 5000, { deviceId: DEV_B, temperatureC: temp, sequence: 100_000 + i }), KEY_B);
      expect(r.statusCode).toBe(201);
    }
    const res = await built.app.inject({ url: `/api/v1/alerts?device=${DEV_B}&parameter=temperature` });
    const list = res.json().alerts;
    expect(list).toHaveLength(1);
    expect(list[0].severity).toBe("caution");
    expect(list[0].startedAt).toBe(start);
    expect(list[0].endedAt).not.toBeNull();
  });

  it("geç gelen (tamponlanmış) eski veri kaydedilir ama son görülme zamanını geri almaz", async () => {
    const before = (await built.app.inject({ url: "/api/v1/devices" }))
      .json()
      .devices.find((d: { deviceCode: string }) => d.deviceCode === DEV_A).lastSeenAt;
    const old = Date.now() - 3 * 3600_000;
    expect((await post(payload(old, { sequence: 5 }))).statusCode).toBe(201);
    const after = (await built.app.inject({ url: "/api/v1/devices" }))
      .json()
      .devices.find((d: { deviceCode: string }) => d.deviceCode === DEV_A).lastSeenAt;
    expect(after).toBe(before);
  });

  it("alarm onayı yönetici anahtarı ister", async () => {
    const { alerts } = (await built.app.inject({ url: `/api/v1/alerts?device=${DEV_B}` })).json();
    const id = alerts[0].id;
    expect((await built.app.inject({ method: "POST", url: `/api/v1/alerts/${id}/ack` })).statusCode).toBe(401);
    expect(
      (
        await built.app.inject({
          method: "POST",
          url: `/api/v1/alerts/${id}/ack`,
          headers: { authorization: "Bearer yanlis-yanlis-yanlis" },
        })
      ).statusCode,
    ).toBe(401);
    const ok = await built.app.inject({ method: "POST", url: `/api/v1/alerts/${id}/ack`, headers: { authorization: `Bearer ${ADMIN}` } });
    expect(ok.statusCode).toBe(200);
    expect(ok.json().alert.acknowledgedAt).toBeGreaterThan(0);
  });

  it("eşikler doğrulanarak güncellenir", async () => {
    const bad = await built.app.inject({
      method: "PUT",
      url: `/api/v1/settings/${DEV_A}`,
      headers: { authorization: `Bearer ${ADMIN}` },
      payload: { ...DEFAULT_SETTINGS, temperatureMin: 30 },
    });
    expect(bad.statusCode).toBe(400);
    const noAuth = await built.app.inject({ method: "PUT", url: `/api/v1/settings/${DEV_A}`, payload: DEFAULT_SETTINGS });
    expect(noAuth.statusCode).toBe(401);
    const good = await built.app.inject({
      method: "PUT",
      url: `/api/v1/settings/${DEV_A}`,
      headers: { authorization: `Bearer ${ADMIN}` },
      payload: { ...DEFAULT_SETTINGS, tdsBaseline: 190, temperatureMax: 16 },
    });
    expect(good.statusCode).toBe(200);
    const got = (await built.app.inject({ url: `/api/v1/settings/${DEV_A}` })).json().settings;
    expect(got.tdsBaseline).toBe(190);
    expect(got.temperatureMax).toBe(16);
  });

  it("zaman serisi: kısa aralıkta ham, uzun aralıkta seyreltilmiş veri döner", async () => {
    const to = Date.now();
    const raw = (
      await built.app.inject({ url: `/api/v1/telemetry/series?device=${DEV_B}&parameter=temperature&from=${to - 3600_000}&to=${to}` })
    ).json();
    expect(raw.raw).toBe(true);
    expect(raw.points.length).toBeGreaterThan(30);
    const b = (
      await built.app.inject({
        url: `/api/v1/telemetry/series?device=${DEV_B}&parameter=temperature&from=${to - 30 * 86400_000}&to=${to}&maxPoints=500`,
      })
    ).json();
    expect(b.raw).toBe(false);
    expect(b.points.length).toBeLessThanOrEqual(1500);
    expect(b.points.some((p: { avg: number | null }) => p.avg !== null)).toBe(true);
    expect(b.points.some((p: { avg: number | null }) => p.avg === null)).toBe(true);
    const tooLong = await built.app.inject({ url: `/api/v1/telemetry/series?device=${DEV_A}&parameter=ph&from=0&to=${to}` });
    expect(tooLong.statusCode).toBe(400);
  });

  it("CSV dışa aktarımı başlık ve satırlarla akış olarak döner", async () => {
    const to = Date.now();
    const res = await built.app.inject({ url: `/api/v1/telemetry.csv?device=${DEV_B}&from=${to - 3600_000}&to=${to}` });
    expect(res.statusCode).toBe(200);
    expect(res.headers["content-type"]).toContain("text/csv");
    expect(res.headers["content-disposition"]).toContain(".csv");
    const lines = res.body.trim().split("\r\n");
    expect(lines[0]).toContain("zaman_utc,zaman_tsi,sicaklik_c");
    expect(lines.length).toBeGreaterThan(30);
  });

  it("bağlantı kesilince alarm başlar, veri gelince kapanır", async () => {
    await built.ingest.checkConnections(Date.now() + 10 * 60_000);
    let list = (await built.app.inject({ url: `/api/v1/alerts?device=${DEV_A}&parameter=connection&status=active` })).json().alerts;
    expect(list).toHaveLength(1);
    expect(list[0].severity).toBe("offline");
    await post(payload(Date.now()));
    list = (await built.app.inject({ url: `/api/v1/alerts?device=${DEV_A}&parameter=connection&status=active` })).json().alerts;
    expect(list).toHaveLength(0);
  });

  it("güvenlik başlıkları ve CORS kısıtlaması", async () => {
    const ok = await built.app.inject({ url: "/api/v1/health", headers: { origin: "http://localhost:3000" } });
    expect(ok.headers["x-content-type-options"]).toBe("nosniff");
    expect(ok.headers["access-control-allow-origin"]).toBe("http://localhost:3000");
    const evil = await built.app.inject({ url: "/api/v1/health", headers: { origin: "https://evil.example" } });
    expect(evil.headers["access-control-allow-origin"]).toBeUndefined();
    expect(evil.statusCode).toBeGreaterThanOrEqual(400);
  });

  it("SQL enjeksiyonu denemesi parametre olarak işlenir", async () => {
    const res = await built.app.inject({ url: `/api/v1/devices/${encodeURIComponent("x'; DROP TABLE telemetry;--")}/recent` });
    expect(res.statusCode).toBe(404);
    const n = await db.query<{ n: number }>("SELECT count(*)::int AS n FROM telemetry");
    expect(n[0]!.n).toBeGreaterThan(0);
  });
});

describe("hız sınırı", () => {
  it("cihaz dakikada sınırdan fazla gönderirse 429 döner", async () => {
    const db = await openDatabase({ inMemory: true });
    const config = loadConfig({ NODE_ENV: "test", DEVICE_KEYS: `${DEV_A}:${KEY_A}`, LOG_LEVEL: "silent", INGEST_RATE_PER_MIN: "5" });
    const { app } = await buildApp({ config, db });
    const codes: number[] = [];
    for (let i = 0; i < 7; i++) {
      const r = await app.inject({
        method: "POST",
        url: "/api/v1/telemetry",
        headers: { "x-device-key": KEY_A },
        payload: payload(Date.now() - 100_000 + i * 5000, { sequence: i }),
      });
      codes.push(r.statusCode);
    }
    expect(codes.slice(0, 5).every((c) => c === 201)).toBe(true);
    expect(codes.at(-1)).toBe(429);
    await app.close();
    await db.close();
  });
});

describe("MQTT (TLS) üzerinden veri alma", () => {
  let broker: Aedes;
  let server: TlsServer;
  let port = 0;
  let dir = "";

  beforeAll(async () => {
    dir = mkdtempSync(join(tmpdir(), "bap-mqtt-"));
    execFileSync(
      "openssl",
      [
        "req",
        "-x509",
        "-newkey",
        "rsa:2048",
        "-nodes",
        "-days",
        "1",
        "-subj",
        "/CN=localhost",
        "-addext",
        "subjectAltName=DNS:localhost,IP:127.0.0.1",
        "-keyout",
        join(dir, "key.pem"),
        "-out",
        join(dir, "cert.pem"),
      ],
      { stdio: "ignore" },
    );
    broker = await Aedes.createBroker();
    // Broker kimlik doğrulaması: kullanıcı/parola
    broker.authenticate = (_client, user, pass, cb) => cb(null, user === "ingest" && pass?.toString() === "mqtt-secret");
    server = createTlsServer(
      { key: readFileSync(join(dir, "key.pem")), cert: readFileSync(join(dir, "cert.pem")) },
      broker.handle as never,
    );
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    port = (server.address() as AddressInfo).port;
  });

  afterAll(async () => {
    await new Promise<void>((r) => broker.close(() => r()));
    server.close();
  });

  it("topic'teki cihazın verisini kaydeder; uyuşmayan veya kayıtsız cihazı reddeder", async () => {
    const db = await openDatabase({ inMemory: true });
    const config = loadConfig({ NODE_ENV: "test", DEVICE_KEYS: `${DEV_A}:${KEY_A}`, LOG_LEVEL: "silent" });
    const { app, ingest } = await buildApp({ config, db });
    const sub = startMqtt(
      {
        url: `mqtts://127.0.0.1:${port}`,
        username: "ingest",
        password: "mqtt-secret",
        caFile: join(dir, "cert.pem"),
        topic: "bap/trout/+/telemetry",
        rejectUnauthorized: true,
      },
      ingest,
      { info: () => {}, warn: () => {}, error: () => {} },
    );
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error("MQTT bağlanamadı")), 8000);
      const iv = setInterval(() => {
        if (sub.status.state === "connected") {
          clearInterval(iv);
          clearTimeout(timer);
          setTimeout(resolve, 300); // abonelik onayı
        }
      }, 50);
    });

    const dev = await mqtt.connectAsync(`mqtts://127.0.0.1:${port}`, {
      username: "ingest",
      password: "mqtt-secret",
      ca: readFileSync(join(dir, "cert.pem")),
    });
    const t = Date.now() - 2000;
    await dev.publishAsync(`bap/trout/${DEV_A}/telemetry`, JSON.stringify(payload(t)), { qos: 1 });
    await dev.publishAsync(`bap/trout/${DEV_B}/telemetry`, JSON.stringify(payload(t + 1000)), { qos: 1 }); // topic ≠ deviceId
    await dev.publishAsync(`bap/trout/${DEV_B}/telemetry`, JSON.stringify(payload(t + 1000, { deviceId: DEV_B })), { qos: 1 }); // kayıtsız
    await dev.publishAsync(`bap/trout/${DEV_A}/telemetry`, "bozuk{json", { qos: 1 });
    await new Promise((r) => setTimeout(r, 800));

    const rows = await db.query<{ n: number; src: string }>("SELECT count(*)::int AS n, max(source) AS src FROM telemetry");
    expect(rows[0]!.n).toBe(1);
    expect(rows[0]!.src).toBe("mqtt");
    const rejected = await db.query<{ n: number }>("SELECT count(*)::int AS n FROM rejected_payloads WHERE source = 'mqtt'");
    expect(rejected[0]!.n).toBe(3);

    await dev.endAsync();
    await sub.stop();
    await app.close();
    await db.close();
  });

  it("yanlış broker parolasıyla bağlanamaz", async () => {
    const c = mqtt.connect(`mqtts://127.0.0.1:${port}`, {
      username: "ingest",
      password: "yanlis",
      ca: readFileSync(join(dir, "cert.pem")),
      reconnectPeriod: 0,
    });
    const err = await new Promise<Error>((r) => c.on("error", r));
    expect(err.message).toMatch(/Not authorized|Bad username/i);
    c.end(true);
  });
});
