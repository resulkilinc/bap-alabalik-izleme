import { Readable } from "node:stream";
import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from "fastify";
import cors from "@fastify/cors";
import helmet from "@fastify/helmet";
import rateLimit from "@fastify/rate-limit";
import { z } from "zod";
import {
  PARAMETERS,
  chooseBucketMs,
  csvCell,
  deviceSettingsSchema,
  findGaps,
  formatDateTime,
  rawSeriesWithGaps,
  type AlertRecord,
  type Reading,
} from "@bap/shared";
import type { AppConfig } from "./config";
import type { DbHandle } from "./db/client";
import { Repo, toAlertRecord } from "./repo";
import { Bus, IngestService } from "./ingest";
import { bearer, deviceForKey, safeEqual } from "./auth";
import type { MqttStatus } from "./mqtt";

export interface AppDeps {
  config: AppConfig;
  db: DbHandle;
  mqttStatus?: () => MqttStatus;
}

export interface BuiltApp {
  app: FastifyInstance;
  ingest: IngestService;
  repo: Repo;
  bus: Bus;
}

const MAX_RANGE_MS = 90 * 86400_000;

const rangeQuery = z.object({
  device: z.string().min(1).max(40),
  from: z.coerce.number().int().nonnegative(),
  to: z.coerce.number().int().nonnegative(),
});

export async function buildApp({ config, db, mqttStatus }: AppDeps): Promise<BuiltApp> {
  const app = Fastify({
    logger:
      config.logLevel === "silent"
        ? false
        : {
            level: config.logLevel,
            // Gizli başlıklar günlüklere yazılmaz
            redact: { paths: ["req.headers.authorization", 'req.headers["x-device-key"]', "req.headers.cookie"], censor: "***" },
          },
    trustProxy: config.trustProxy,
    bodyLimit: 16 * 1024,
  });

  const repo = new Repo(db);
  const bus = new Bus();
  const ingest = new IngestService(repo, bus, {
    allowedDevices: () => new Set(config.deviceKeys.keys()),
    ratePerMin: config.ingestRatePerMin,
    log: app.log,
  });

  await app.register(helmet, {
    contentSecurityPolicy: { directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] } },
    crossOriginResourcePolicy: { policy: "cross-origin" },
    hsts: config.env === "production" ? { maxAge: 63072000, includeSubDomains: true } : false,
  });
  await app.register(cors, {
    origin: (origin, cb) => {
      // Cihazlar (Origin başlığı olmadan) ve izinli web kökenleri
      if (!origin || config.corsOrigins.includes(origin)) cb(null, true);
      else cb(new Error("CORS: izin verilmeyen köken"), false);
    },
    methods: ["GET", "POST", "PUT"],
    allowedHeaders: ["Content-Type", "Authorization", "X-Device-Key"],
    maxAge: 600,
  });
  await app.register(rateLimit, {
    global: true,
    max: 600,
    timeWindow: "1 minute",
    errorResponseBuilder: (_req, ctx) => ({
      statusCode: 429,
      error: `Çok fazla istek. ${Math.ceil(ctx.ttl / 1000)} saniye sonra tekrar deneyin.`,
    }),
  });

  app.setErrorHandler((err: Error & { statusCode?: number; validation?: unknown }, req, reply) => {
    const code = err.statusCode && err.statusCode >= 400 ? err.statusCode : 500;
    if (code >= 500) req.log.error({ err }, "İşlenmeyen hata");
    void reply.status(code).send({ error: code >= 500 ? "Sunucu hatası" : err.message });
  });
  app.setNotFoundHandler((_req, reply) => void reply.status(404).send({ error: "Bulunamadı" }));

  const requireAdmin = (req: FastifyRequest, reply: FastifyReply): boolean => {
    if (!config.adminToken) {
      void reply.status(503).send({ error: "Yönetici anahtarı sunucuda tanımlı değil (ADMIN_TOKEN)" });
      return false;
    }
    const t = bearer(req.headers.authorization);
    if (!t || !safeEqual(t, config.adminToken)) {
      void reply.status(401).send({ error: "Yönetici anahtarı geçersiz" });
      return false;
    }
    return true;
  };

  const deviceOr404 = async (code: string, reply: FastifyReply) => {
    const d = await repo.getDevice(code);
    if (!d) void reply.status(404).send({ error: "Cihaz bulunamadı" });
    return d;
  };

  const badRequest = (reply: FastifyReply, err: z.ZodError) =>
    reply.status(400).send({ error: "Geçersiz istek", details: err.issues.map((i) => `${i.path.join(".")}: ${i.message}`) });

  // ───────────── Sağlık ─────────────
  app.get("/api/v1/health", async () => ({
    ok: true,
    time: Date.now(),
    db: (await db.ping()) ? "ok" : "error",
    dbKind: db.kind,
    mqtt: mqttStatus?.().state ?? "disabled",
  }));

  // ───────────── Telemetri alma (HTTP) ─────────────
  app.post(
    "/api/v1/telemetry",
    {
      config: {
        rateLimit: {
          max: config.ingestRatePerMin,
          timeWindow: "1 minute",
          keyGenerator: (req: FastifyRequest) => `dev:${String(req.headers["x-device-key"] ?? req.ip).slice(0, 64)}`,
        },
      },
    },
    async (req, reply) => {
      const deviceId = deviceForKey(config.deviceKeys, req.headers["x-device-key"] as string | undefined);
      if (!deviceId) {
        await repo.logRejected("http", null, "Geçersiz veya eksik X-Device-Key", "");
        return reply.status(401).send({ error: "Geçersiz veya eksik cihaz anahtarı (X-Device-Key)" });
      }
      const res = await ingest.ingest(req.body, "http", { authenticatedDeviceId: deviceId });
      switch (res.status) {
        case "stored":
          return reply.status(201).send({ ok: true, stored: true });
        case "duplicate":
          return reply.status(200).send({ ok: true, stored: false, duplicate: true });
        case "rejected":
          return reply.status(422).send({ error: "Geçersiz telemetri", details: res.errors });
        case "unauthorized":
          return reply.status(403).send({ error: res.reason });
        case "rate_limited":
          return reply.status(429).send({ error: "Cihaz çok sık veri gönderiyor" });
      }
    },
  );

  // ───────────── Cihazlar ─────────────
  app.get("/api/v1/devices", async () => {
    const list = await repo.listDevices();
    return {
      devices: list.map((d) => ({
        deviceCode: d.deviceCode,
        name: d.name,
        location: d.location,
        firmwareVersion: d.firmwareVersion,
        lastSeenAt: d.lastSeenAt?.getTime() ?? null,
        status: d.status,
      })),
    };
  });

  app.put("/api/v1/devices/:code", async (req, reply) => {
    if (!requireAdmin(req, reply)) return;
    const body = z
      .object({ name: z.string().min(1).max(80).optional(), location: z.string().max(120).nullable().optional() })
      .strict()
      .safeParse(req.body);
    if (!body.success) return badRequest(reply, body.error);
    const d = await deviceOr404((req.params as { code: string }).code, reply);
    if (!d) return;
    await repo.updateDevice(d.id, body.data);
    ingest.forget(d.deviceCode);
    return { ok: true };
  });

  app.get("/api/v1/devices/:code/recent", async (req, reply) => {
    const q = z.object({ minutes: z.coerce.number().int().min(1).max(240).default(120) }).safeParse(req.query);
    if (!q.success) return badRequest(reply, q.error);
    const d = await deviceOr404((req.params as { code: string }).code, reply);
    if (!d) return;
    return { readings: await repo.recentReadings(d.id, d.deviceCode, Date.now() - q.data.minutes * 60_000) };
  });

  // ───────────── Zaman serisi (seyreltilmiş) ─────────────
  app.get("/api/v1/telemetry/series", async (req, reply) => {
    const q = rangeQuery
      .extend({ parameter: z.enum(PARAMETERS), maxPoints: z.coerce.number().int().min(10).max(3000).default(1200) })
      .safeParse(req.query);
    if (!q.success) return badRequest(reply, q.error);
    const { from, to, parameter, maxPoints } = q.data;
    if (to <= from || to - from > MAX_RANGE_MS) return reply.status(400).send({ error: "Geçersiz tarih aralığı (en fazla 90 gün)" });
    const d = await deviceOr404(q.data.device, reply);
    if (!d) return;
    const bucketMs = chooseBucketMs(to - from, maxPoints);
    // Kısa aralık ve az nokta → ham veri; aksi halde kovalara bölünmüş ortalama
    if (bucketMs <= 5000 && (await repo.countRows(d.id, from, to)) <= maxPoints) {
      const readings = await repo.recentReadings(d.id, d.deviceCode, from, to, maxPoints);
      const points = rawSeriesWithGaps(readings, parameter, 30_000);
      return {
        raw: true,
        bucketMs: 5000,
        points,
        gaps: findGaps(
          readings.map((r) => r.t),
          30_000,
          from,
          to,
        ),
      };
    }
    const points = await repo.seriesBuckets(d.id, parameter, from, to, bucketMs);
    const gapMs = Math.max(30_000, bucketMs * 1.5);
    return {
      raw: false,
      bucketMs,
      points,
      gaps: findGaps(
        points.filter((p) => p.n + p.err > 0).map((p) => p.t),
        gapMs,
        from,
        to,
      ),
    };
  });

  // ───────────── CSV dışa aktarım (akış) ─────────────
  app.get("/api/v1/telemetry.csv", { config: { rateLimit: { max: 20, timeWindow: "1 minute" } } }, async (req, reply) => {
    const q = rangeQuery.safeParse(req.query);
    if (!q.success) return badRequest(reply, q.error);
    const { from, to } = q.data;
    if (to <= from || to - from > MAX_RANGE_MS) return reply.status(400).send({ error: "Geçersiz tarih aralığı (en fazla 90 gün)" });
    const d = await deviceOr404(q.data.device, reply);
    if (!d) return;
    const name = `${d.deviceCode}-${new Date(from).toISOString().slice(0, 10)}_${new Date(to).toISOString().slice(0, 10)}.csv`.replace(
      /[^A-Za-z0-9_.-]/g,
      "_",
    );
    reply.header("Content-Type", "text/csv; charset=utf-8");
    reply.header("Content-Disposition", `attachment; filename="${name}"`);
    reply.header("Cache-Control", "no-store");
    const iter = repo.iterateRows(d.id, from, to);
    async function* gen() {
      yield "﻿zaman_utc,zaman_tsi,sicaklik_c,ph,tds_ppm,ec_us_cm,rssi_dbm,pil_v,sira_no,sensor_durumu,kaynak\r\n";
      for await (const rows of iter) {
        let chunk = "";
        for (const r of rows) {
          chunk +=
            [
              r.timestamp.toISOString(),
              formatDateTime(r.timestamp.getTime()),
              r.temperatureC,
              r.ph,
              r.tdsPpm,
              r.ecUsCm,
              r.rssi,
              r.batteryV,
              r.sequence,
              r.sensorStatus ? JSON.stringify(r.sensorStatus) : "",
              r.source,
            ]
              .map((v) => csvCell(v as string | number | null))
              .join(",") + "\r\n";
        }
        yield chunk;
      }
    }
    return reply.send(Readable.from(gen()));
  });

  // ───────────── Alarmlar ─────────────
  app.get("/api/v1/alerts", async (req, reply) => {
    const q = z
      .object({
        device: z.string().max(40).optional(),
        from: z.coerce.number().int().optional(),
        to: z.coerce.number().int().optional(),
        parameter: z.enum(["temperature", "ph", "tds", "connection"]).optional(),
        severity: z.enum(["caution", "critical", "sensor_error", "offline"]).optional(),
        status: z.enum(["active", "ended"]).optional(),
        limit: z.coerce.number().int().min(1).max(1000).default(200),
      })
      .safeParse(req.query);
    if (!q.success) return badRequest(reply, q.error);
    let deviceId: string | undefined;
    if (q.data.device) {
      const d = await deviceOr404(q.data.device, reply);
      if (!d) return;
      deviceId = d.id;
    }
    const rows = await repo.listAlerts({ ...q.data, deviceId });
    return { alerts: rows.map((r) => toAlertRecord(r.a, r.code)) satisfies AlertRecord[] };
  });

  app.post("/api/v1/alerts/:id/ack", async (req, reply) => {
    if (!requireAdmin(req, reply)) return;
    const id = z
      .string()
      .uuid()
      .safeParse((req.params as { id: string }).id);
    if (!id.success) return reply.status(400).send({ error: "Geçersiz alarm kimliği" });
    const found = await repo.getAlert(id.data);
    if (!found) return reply.status(404).send({ error: "Alarm bulunamadı" });
    const row = found.a.acknowledgedAt ? found.a : await repo.updateAlert(id.data, { acknowledgedAt: new Date() });
    const rec = toAlertRecord(row!, found.code);
    bus.emit("alert", rec);
    return { alert: rec };
  });

  // ───────────── Ayarlar ─────────────
  app.get("/api/v1/settings/:code", async (req, reply) => {
    const d = await deviceOr404((req.params as { code: string }).code, reply);
    if (!d) return;
    return { settings: (await ingest.settingsFor(d.deviceCode)).settings };
  });

  app.put("/api/v1/settings/:code", async (req, reply) => {
    if (!requireAdmin(req, reply)) return;
    const s = deviceSettingsSchema.safeParse(req.body);
    if (!s.success) return badRequest(reply, s.error);
    const d = await deviceOr404((req.params as { code: string }).code, reply);
    if (!d) return;
    return { settings: await ingest.updateSettings(d.deviceCode, s.data) };
  });

  // ───────────── Kalibrasyon ─────────────
  app.get("/api/v1/calibrations", async (req, reply) => {
    const q = z.object({ device: z.string().max(40) }).safeParse(req.query);
    if (!q.success) return badRequest(reply, q.error);
    const d = await deviceOr404(q.data.device, reply);
    if (!d) return;
    const rows = await repo.listCalibrations(d.id);
    return {
      calibrations: rows.map((c) => ({
        id: c.id,
        sensorType: c.sensorType,
        performedAt: c.performedAt.getTime(),
        referenceValue: c.referenceValue,
        rawValue: c.rawValue,
        notes: c.notes,
      })),
    };
  });

  app.post("/api/v1/calibrations", async (req, reply) => {
    if (!requireAdmin(req, reply)) return;
    const b = z
      .object({
        device: z.string().max(40),
        sensorType: z.enum(["ph", "tds", "ec", "temperature"]),
        performedAt: z.coerce.number().int().positive(),
        referenceValue: z.number().finite().nullable().optional(),
        rawValue: z.number().finite().nullable().optional(),
        coefficientData: z.record(z.string(), z.number().finite()).optional(),
        notes: z.string().max(500).optional(),
      })
      .strict()
      .safeParse(req.body);
    if (!b.success) return badRequest(reply, b.error);
    const d = await deviceOr404(b.data.device, reply);
    if (!d) return;
    const row = await repo.addCalibration({
      deviceId: d.id,
      sensorType: b.data.sensorType,
      performedAt: new Date(b.data.performedAt),
      referenceValue: b.data.referenceValue ?? null,
      rawValue: b.data.rawValue ?? null,
      coefficientData: b.data.coefficientData ?? null,
      notes: b.data.notes ?? null,
    });
    return reply.status(201).send({ id: row.id });
  });

  // ───────────── Canlı akış (Server-Sent Events) ─────────────
  let sseClients = 0;
  const MAX_SSE = 300;
  app.get("/api/v1/stream", { config: { rateLimit: { max: 30, timeWindow: "1 minute" } } }, (req, reply) => {
    const q = z.object({ device: z.string().max(40).optional() }).safeParse(req.query);
    if (!q.success) return badRequest(reply, q.error);
    if (sseClients >= MAX_SSE) return reply.status(503).send({ error: "Canlı akış kapasitesi dolu" });
    const device = q.data.device;
    sseClients++;
    reply.hijack();
    const res = reply.raw;
    // CORS ve güvenlik başlıkları (hijack sonrası el ile)
    const headers: Record<string, string> = {};
    for (const [k, v] of Object.entries(reply.getHeaders())) if (v !== undefined) headers[k] = String(v);
    res.writeHead(200, {
      ...headers,
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    });
    res.write(`retry: 3000\n: bağlandı\n\n`);
    const send = (event: string, data: unknown) => res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    const onTelemetry = (r: Reading) => (!device || r.deviceId === device) && send("telemetry", r);
    const onAlert = (a: AlertRecord) => (!device || a.deviceId === device) && send("alert", a);
    const onSettings = (s: { deviceId: string }) => (!device || s.deviceId === device) && send("settings", s);
    const onDevice = (s: { deviceId: string }) => (!device || s.deviceId === device) && send("device", s);
    bus.on("telemetry", onTelemetry);
    bus.on("alert", onAlert);
    bus.on("settings", onSettings);
    bus.on("device", onDevice);
    const ping = setInterval(() => res.write(`: ping ${Date.now()}\n\n`), 15_000);
    const cleanup = () => {
      clearInterval(ping);
      bus.off("telemetry", onTelemetry);
      bus.off("alert", onAlert);
      bus.off("settings", onSettings);
      bus.off("device", onDevice);
      sseClients--;
    };
    req.raw.on("close", cleanup);
  });

  return { app, ingest, repo, bus };
}
