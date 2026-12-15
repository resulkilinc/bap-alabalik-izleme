import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { E2E } from "../playwright.config";
import { forceDemo, reading, send } from "./helpers";

test.describe("Demo modu", () => {
  test.beforeEach(async ({ page }) => forceDemo(page));

  test("tüm rotalar hatasız açılır", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
    for (const path of ["/", "/dashboard", "/history", "/alerts", "/about", "/settings", "/presentation"]) {
      const res = await page.goto(path);
      expect(res?.status(), path).toBe(200);
      await expect(page.locator("h1").first()).toBeVisible();
    }
    expect(errors).toEqual([]);
  });

  test("panel demo veriyi açıkça etiketli gösterir", async ({ page }) => {
    await page.goto("/dashboard");
    await expect(page.getByTestId("source-badge").first()).toHaveAttribute("data-source", "demo");
    await expect(page.getByTestId("source-badge").first()).toHaveText(/Demo veri/);
    for (const p of ["temperature", "ph", "tds"]) {
      await expect(page.getByTestId(`sensor-card-${p}`)).toContainText(/\d/);
    }
    await expect(page.getByTestId("main-chart")).toBeVisible();
    await expect(page.getByTestId("chart-summary")).toContainText(/en düşük/);
  });

  test("bağlantı kesilince önce Gecikmeli, sonra Çevrimdışı olur; son değer soluklaşır", async ({ page }) => {
    await page.clock.install();
    await page.goto("/dashboard");
    const state = page.getByTestId("connection-state").first();
    await expect(state).toHaveAttribute("data-state", /live|delayed/);
    await page.getByTestId("demo-outage").click();
    await page.clock.fastForward("00:45");
    await expect(state).toHaveAttribute("data-state", "delayed");
    await page.clock.fastForward("02:00");
    await expect(state).toHaveAttribute("data-state", "offline");
    await expect(page.getByTestId("status-header")).toHaveAttribute("data-overall", "offline");
    await expect(page.getByTestId("sensor-card-temperature")).toContainText("canlı değil");
    // Değer ekranda kalır
    await expect(page.getByTestId("sensor-card-temperature")).toContainText(/\d+,\d/);
  });

  test("eşik ayarı kaydedilir ve doğrulama hatası gösterilir", async ({ page }) => {
    await page.goto("/settings");
    await expect(page.getByTestId("threshold-disclaimer")).toContainText("uzman değerlendirmesine göre");
    await page.getByLabel("Tercih üst sınırı (°C)").fill("5");
    await page.getByTestId("save-settings").click();
    await expect(page.getByTestId("settings-status")).toContainText("düzeltin");
    await page.getByLabel("Tercih üst sınırı (°C)").fill("16.5");
    await page.getByTestId("save-settings").click();
    await expect(page.getByTestId("settings-status")).toContainText("kaydedildi");
  });

  test("geçmiş: tarih filtresi, karşılaştırma ve CSV indirme", async ({ page }) => {
    await page.goto("/history");
    await page.getByRole("button", { name: "Son 7 gün" }).click();
    await expect(page.getByText(/ortalamadır/).first()).toBeVisible();
    await page.getByTestId("compare-toggle").click();
    await expect(page.getByTestId("compare-view").getByRole("img")).toHaveCount(4);
    await page.getByRole("button", { name: "Son 6 saat" }).click();
    const [download] = await Promise.all([page.waitForEvent("download"), page.getByTestId("csv-download").click()]);
    expect(download.suggestedFilename()).toMatch(/demo-olcumler-.*\.csv$/);
    const text = await (await download.createReadStream()).toArray().then((c) => Buffer.concat(c).toString("utf8"));
    expect(text).toContain("zaman_utc,zaman_tsi,sicaklik_c");
    expect(text).toContain("DEMO-SIMULASYON");
  });

  test("alarm geçmişi filtrelenebilir", async ({ page }) => {
    await page.goto("/alerts");
    await expect(page.getByTestId("alerts-list")).toBeVisible();
    await page.getByTestId("filter-parameter").selectOption("connection");
    await expect(page.getByTestId("alerts-empty")).toBeVisible();
  });

  test("sunum modu bölümler arasında gezinir", async ({ page }) => {
    await page.goto("/presentation");
    await expect(page.getByTestId("presentation-overall")).toBeVisible();
    await page.getByTestId("presentation-play").click();
    await page.getByTestId("presentation-next").click();
    await expect(page.getByTestId("main-chart")).toBeVisible();
    await page.keyboard.press("ArrowRight");
    await expect(page.getByText("Web paneli")).toBeVisible();
  });

  test("erişilebilirlik: ciddi/kritik axe ihlali yok", async ({ page }) => {
    for (const path of ["/", "/dashboard", "/settings", "/alerts"]) {
      await page.goto(path);
      await page.waitForTimeout(800);
      const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
      const bad = r.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
      expect(bad.map((v) => `${path}: ${v.id} (${v.nodes.length})`)).toEqual([]);
    }
  });
});

test.describe("Mobil", () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  test("alt navigasyon çalışır ve kritik değerler ilk ekranda görünür", async ({ page }) => {
    await forceDemo(page);
    await page.goto("/dashboard");
    const nav = page.getByTestId("bottom-nav");
    await expect(nav).toBeVisible();
    const card = page.getByTestId("sensor-card-temperature");
    const box = await card.boundingBox();
    expect(box!.y).toBeLessThan(844);
    // Yatay kaydırma olmamalı
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    await nav.getByRole("link", { name: "Alarmlar" }).click();
    await expect(page).toHaveURL(/\/alerts$/);
  });
});

test.describe.serial("Gerçek veri (cihaz simülasyonu, PostgreSQL)", () => {
  test("geçersiz payload ve yanlış anahtar reddedilir", async ({ request }) => {
    expect((await send(request, reading(Date.now(), { ph: 19 }))).status()).toBe(422);
    expect((await send(request, reading(Date.now()), "yanlis-anahtar-0000000000")).status()).toBe(401);
  });

  test("ilk gerçek veri gelince otomatik mod demodan çıkar ve SSE ile canlı güncellenir", async ({ page, request }) => {
    // (Zaman damgaları birkaç dakika geriden: sonraki alarm testi daha yeni ölçümler gönderir)
    const base = Date.now() - 300_000;
    expect((await send(request, reading(base, { temperatureC: 14.4 }))).status()).toBe(201);
    await page.goto("/dashboard");
    await expect(page.getByTestId("source-badge").first()).toHaveAttribute("data-source", "real", { timeout: 15_000 });
    await expect(page.getByTestId("sensor-card-temperature")).toContainText("14,4");
    const t0 = Date.now();
    expect((await send(request, reading(base + 5000, { temperatureC: 15.7, sequence: 999_001 }))).status()).toBe(201);
    await expect(page.getByTestId("sensor-card-temperature")).toContainText("15,7", { timeout: 3000 });
    expect(Date.now() - t0).toBeLessThan(3000);
    // Veri 5 dakika eski: canlı gibi gösterilmemeli
    await expect(page.getByTestId("connection-state").first()).toHaveAttribute("data-state", "offline");
  });

  test("süren sıcaklık ihlali alarm oluşturur ve panelde görünür", async ({ page, request }) => {
    // Son 2 dakika boyunca 5 sn'de bir 18,6 °C (tercih bandı üstü)
    const end = Date.now();
    for (let t = end - 110_000; t <= end; t += 5000) {
      const r = await send(request, reading(t, { temperatureC: 18.6, sequence: 500_000 + (Math.floor(t / 5000) % 100_000) }));
      expect([200, 201]).toContain(r.status());
    }
    await page.goto("/dashboard");
    await expect(page.getByTestId("connection-state").first()).toHaveAttribute("data-state", "live");
    await expect(page.getByTestId("status-header")).toHaveAttribute("data-overall", "caution", { timeout: 10_000 });
    await expect(page.getByTestId("risk-items")).toContainText("Sıcaklık");
    await expect(page.getByTestId("sensor-card-temperature")).toHaveAttribute("data-level", "caution");
    await page.goto("/alerts");
    await expect(page.getByTestId("alert-row").first()).toContainText("Sıcaklık");
    const api = await request.get(`${E2E.api}/api/v1/alerts?device=${E2E.deviceId}&status=active`);
    expect((await api.json()).alerts.some((a: { parameter: string }) => a.parameter === "temperature")).toBe(true);
  });

  test("veriler geçmişte saklanır ve CSV sunucudan iner", async ({ page }) => {
    await page.goto("/history");
    await expect(page.getByTestId("source-badge").first()).toHaveAttribute("data-source", "real", { timeout: 15_000 });
    await page.getByRole("button", { name: "Son 6 saat" }).click();
    await expect(page.getByText(/en yüksek 18,6 °C/).first()).toBeVisible({ timeout: 10_000 });
    const [download] = await Promise.all([page.waitForEvent("download"), page.getByTestId("csv-download").click()]);
    expect(download.suggestedFilename()).toMatch(/^SIM-TRT-001-.*\.csv$/);
  });

  test("ön yüz paketinde gizli bilgi yoktur", async ({ page }) => {
    const bodies: string[] = [];
    page.on("response", async (r) => {
      if (r.url().includes("/_next/static/") && r.url().endsWith(".js")) bodies.push(await r.text());
    });
    await page.goto("/dashboard");
    await page.goto("/settings");
    await page.waitForLoadState("networkidle");
    const all = bodies.join("\n");
    expect(all).not.toContain(E2E.deviceKey);
    expect(all).not.toContain(E2E.adminToken);
    expect(all).not.toMatch(/mqtts?:\/\/[^"'\s]*:[^"'\s]*@/);
  });
});
