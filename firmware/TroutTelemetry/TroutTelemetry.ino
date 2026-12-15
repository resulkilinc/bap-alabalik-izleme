// ─────────────────────────────────────────────────────────────────────────────
// Alabalık Su Kalitesi İzleme — ESP32-S3 telemetri firmware'i
// KSÜ BAP / LAP projesi
//
// Katmanlar:
//   sensors.h     → sensör okuma + kalibrasyon (kendi çalışan okuma kodunuz varsa buraya taşıyın)
//   telemetry.h   → Wi-Fi, NTP, MQTT(TLS)/HTTPS gönderimi, çevrimdışı tampon, yeniden bağlanma
//   settings.h    → NVS'te saklanan ayarlar + seri port komutları
//
// Gerekli kütüphaneler (Arduino Kütüphane Yöneticisi):
//   PubSubClient (Nick O'Leary), ArduinoJson (7.x), OneWire, DallasTemperature,
//   Adafruit ADS1X15, Adafruit SSD1306 + Adafruit GFX (ENABLE_OLED=1 ise)
// Kart: "ESP32S3 Dev Module" (esp32 çekirdeği 3.x)
// ─────────────────────────────────────────────────────────────────────────────
#include <Arduino.h>
#include <Wire.h>
#include "config.h"
#include "settings.h"
#include "sensors.h"
#include "telemetry.h"
#if ENABLE_OLED
#include <Adafruit_GFX.h>
#include <Adafruit_SSD1306.h>
Adafruit_SSD1306 oled(128, 64, &Wire, -1);
bool oledOk = false;
#endif

static uint32_t lastSampleMs = 0;
static Measurement lastMeasurement;

static void drawOled(const Measurement& m) {
#if ENABLE_OLED
  if (!oledOk) return;
  oled.clearDisplay();
  oled.setTextColor(SSD1306_WHITE);
  oled.setTextSize(1);
  oled.setCursor(0, 0);
  oled.printf("%s %s", settings.deviceId.c_str(), telemetryStatusText());
  oled.setTextSize(2);
  oled.setCursor(0, 14);
  if (isnan(m.temperatureC)) oled.print("T  --");
  else oled.printf("T %.1fC", m.temperatureC);
  oled.setCursor(0, 32);
  if (isnan(m.ph)) oled.print("pH --");
  else oled.printf("pH %.2f", m.ph);
  oled.setTextSize(1);
  oled.setCursor(0, 54);
  if (isnan(m.tdsPpm)) oled.print("TDS --");
  else oled.printf("TDS %.0f ppm", m.tdsPpm);
  oled.display();
#else
  (void)m;
#endif
}

static void localBuzzer(const Measurement& m) {
#if PIN_BUZZER > 0
  bool warn = (!isnan(m.temperatureC) && m.temperatureC > LOCAL_TEMP_MAX) ||
              (!isnan(m.ph) && (m.ph < LOCAL_PH_MIN || m.ph > LOCAL_PH_MAX));
  digitalWrite(PIN_BUZZER, warn && (millis() / 500) % 6 == 0 ? HIGH : LOW);
#else
  (void)m;
#endif
}

void setup() {
  Serial.begin(115200);
  delay(300);
  Serial.println();
  Serial.printf("Alabalik su izleme firmware %s\n", FIRMWARE_VERSION);
#if PIN_BUZZER > 0
  pinMode(PIN_BUZZER, OUTPUT);
  digitalWrite(PIN_BUZZER, LOW);
#endif
  Wire.begin(PIN_I2C_SDA, PIN_I2C_SCL);
  settingsLoad();
  sensorsBegin();
#if ENABLE_OLED
  oledOk = oled.begin(SSD1306_SWITCHCAPVCC, 0x3C);
  if (oledOk) {
    oled.clearDisplay();
    oled.setTextColor(SSD1306_WHITE);
    oled.setCursor(0, 0);
    oled.println("Alabalik izleme");
    oled.println(FIRMWARE_VERSION);
    oled.display();
  }
#endif
  settingsPrintHelp();
  telemetryBegin();
}

void loop() {
  settingsHandleSerial();  // "set wifi_ssid ...", "cal ph7", "show" ...
  telemetryLoop();         // bağlantı bakımı + tampon boşaltma (engellemesiz)

  const uint32_t intervalMs = max<uint32_t>(MIN_INTERVAL_S, settings.intervalS) * 1000UL;
  if (millis() - lastSampleMs >= intervalMs || lastSampleMs == 0) {
    lastSampleMs = millis();
    Measurement m = sensorsRead();
    lastMeasurement = m;
    drawOled(m);
    telemetrySubmit(m);  // gönderir; bağlantı yoksa tampona alır
  }
  localBuzzer(lastMeasurement);
  delay(10);
}
