import { defineConfig, devices } from "@playwright/test";

/**
 * Uçtan uca testler: gerçek arka uç (PostgreSQL) + üretim derlemesi web.
 * Gerekli: E2E_DATABASE_URL (boş bir test veritabanı). Ayrıntı: README › Test.
 */
const API_PORT = 4100;
const WEB_PORT = 3100;
export const E2E = {
  api: `http://localhost:${API_PORT}`,
  web: `http://localhost:${WEB_PORT}`,
  deviceId: "SIM-TRT-001",
  deviceKey: "e2e-device-key-0123456789",
  adminToken: "e2e-admin-token-0123456789abcdef",
};

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 60_000,
  reporter: [["list"]],
  globalSetup: "./e2e/global-setup.ts",
  use: {
    baseURL: E2E.web,
    trace: "retain-on-failure",
    locale: "tr-TR",
    timezoneId: "Europe/Istanbul",
    launchOptions: { args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] },
  },
  projects: [
    {
      name: "masaustu",
      use: { ...devices["Desktop Chrome"], channel: process.env.PW_CHANNEL || undefined, viewport: { width: 1440, height: 900 } },
    },
  ],
  webServer: [
    {
      command: "npx tsx src/index.ts",
      cwd: "../server",
      port: API_PORT,
      reuseExistingServer: false,
      timeout: 60_000,
      env: {
        NODE_ENV: "test",
        PORT: String(API_PORT),
        DATABASE_URL: process.env.E2E_DATABASE_URL ?? "",
        PGLITE_DIR: "./data/pglite-e2e",
        DEVICE_KEYS: `${E2E.deviceId}:${E2E.deviceKey}`,
        ADMIN_TOKEN: E2E.adminToken,
        CORS_ORIGINS: E2E.web,
        LOG_LEVEL: "warn",
      },
    },
    {
      command: `npx next start --port ${WEB_PORT}`,
      port: WEB_PORT,
      reuseExistingServer: false,
      timeout: 60_000,
    },
  ],
});
