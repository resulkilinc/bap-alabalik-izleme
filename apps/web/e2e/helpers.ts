import type { APIRequestContext, Page } from "@playwright/test";
import { E2E } from "../playwright.config";

export async function forceDemo(page: Page) {
  await page.addInitScript(() => localStorage.setItem("bap.mode", "demo"));
}

export function reading(t: number, over: Record<string, unknown> = {}) {
  return {
    deviceId: E2E.deviceId,
    timestamp: new Date(t).toISOString(),
    temperatureC: 14.2,
    ph: 7.31,
    tdsPpm: 188,
    ecUsCm: 376,
    rssi: -58,
    batteryV: null,
    sequence: Math.floor(t / 5000) % 1_000_000,
    firmwareVersion: "e2e-1.0",
    sensorStatus: { temperature: "ok", ph: "ok", tds: "ok", ec: "ok" },
    ...over,
  };
}

export async function send(request: APIRequestContext, body: unknown, key = E2E.deviceKey) {
  return request.post(`${E2E.api}/api/v1/telemetry`, { data: body, headers: { "X-Device-Key": key } });
}
