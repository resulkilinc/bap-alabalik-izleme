// Telemetri gönderme katmanı: Wi-Fi + NTP + MQTT (TLS) veya HTTPS POST.
// - Wi-Fi/broker koparsa üstel beklemeyle (2 sn → 60 sn) kendiliğinden yeniden bağlanır.
// - Bağlantı yokken ölçümler RAM'deki halka tampona alınır, bağlantı gelince sırayla gönderilir.
// - Zaman damgası NTP ile UTC'dir; saat senkronize olmadan veri gönderilmez.
#pragma once
#include <Arduino.h>
#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <HTTPClient.h>
#include <PubSubClient.h>
#include <ArduinoJson.h>
#include <time.h>
#include "config.h"
#include "ca_cert.h"
#include "settings.h"
#include "sensors.h"

struct Queued {
  time_t ts;
  uint16_t ms;
  uint32_t seq;
  Measurement m;
  int8_t rssi;
};

inline WiFiClientSecure tlsClient;
inline PubSubClient mqttClient(tlsClient);
inline Queued queue[OFFLINE_BUFFER_SIZE];
inline uint16_t qHead = 0, qCount = 0;
inline uint32_t seqCounter = 0;
inline uint32_t nextWifiAttempt = 0, wifiBackoff = 2000;
inline uint32_t nextMqttAttempt = 0, mqttBackoff = 2000;
inline bool timeSynced = false;

inline bool tlsConfigured() {
  if (strlen(ROOT_CA_PEM) > 20) { tlsClient.setCACert(ROOT_CA_PEM); return true; }
  if (settings.tlsInsecure) { tlsClient.setInsecure(); return true; }  // YALNIZCA laboratuvar testi
  return false;
}

inline const char* telemetryStatusText() {
  if (WiFi.status() != WL_CONNECTED) return "WiFi yok";
  if (!timeSynced) return "saat";
  if (settings.mode == "mqtt" && !mqttClient.connected()) return "MQTT yok";
  return qCount ? "tampon" : "canli";
}

inline void telemetryBegin() {
  // Sıra numarası açılış sayısına göre ötelenir (yeniden başlatmada çakışma olmaz)
  seqCounter = (settings.bootCount % 2000) * 1000000UL;
  WiFi.mode(WIFI_STA);
  WiFi.setAutoReconnect(true);
  WiFi.persistent(false);
  configTime(0, 0, "pool.ntp.org", "time.google.com", "time.cloudflare.com");
  if (!tlsConfigured()) Serial.println(F("UYARI: ca_cert.h bos ve tls_insecure kapali; TLS baglantisi kurulmayacak."));
  if (settings.mode == "mqtt") {
    mqttClient.setServer(settings.mqttHost.c_str(), settings.mqttPort);
    mqttClient.setBufferSize(768);
    mqttClient.setKeepAlive(30);
    mqttClient.setSocketTimeout(10);
  }
}

static void ensureWifi() {
  if (WiFi.status() == WL_CONNECTED) { wifiBackoff = 2000; return; }
  if (!settings.wifiSsid.length() || millis() < nextWifiAttempt) return;
  Serial.printf("Wi-Fi'ye baglaniliyor: %s\n", settings.wifiSsid.c_str());
  WiFi.disconnect();
  WiFi.begin(settings.wifiSsid.c_str(), settings.wifiPass.c_str());
  nextWifiAttempt = millis() + wifiBackoff;
  wifiBackoff = min<uint32_t>(wifiBackoff * 2, 60000);
}

static void ensureTime() {
  if (timeSynced) return;
  time_t now = time(nullptr);
  if (now > 1700000000) {  // 2023 sonrası → NTP senkronize
    timeSynced = true;
    Serial.println(F("NTP saati senkronize"));
  }
}

static void ensureMqtt() {
  if (settings.mode != "mqtt" || WiFi.status() != WL_CONNECTED) return;
  if (mqttClient.connected()) { mqttBackoff = 2000; return; }
  if (millis() < nextMqttAttempt || !settings.mqttHost.length() || !tlsConfigured()) return;
  String clientId = settings.deviceId + "-" + String((uint32_t)ESP.getEfuseMac(), HEX);
  Serial.printf("MQTT'ye baglaniliyor: %s:%u\n", settings.mqttHost.c_str(), settings.mqttPort);
  if (mqttClient.connect(clientId.c_str(), settings.mqttUser.c_str(), settings.mqttPass.c_str())) {
    Serial.println(F("MQTT bagli"));
    mqttBackoff = 2000;
  } else {
    Serial.printf("MQTT hatasi: %d\n", mqttClient.state());
    nextMqttAttempt = millis() + mqttBackoff;
    mqttBackoff = min<uint32_t>(mqttBackoff * 2, 60000);
  }
}

static void addStatus(JsonObject st, const char* key, const char* v) {
  if (v) st[key] = v;
}

static String buildPayload(const Queued& q) {
  JsonDocument doc;
  char ts[32];
  struct tm tmv;
  gmtime_r(&q.ts, &tmv);
  snprintf(ts, sizeof(ts), "%04d-%02d-%02dT%02d:%02d:%02d.%03uZ", tmv.tm_year + 1900, tmv.tm_mon + 1, tmv.tm_mday, tmv.tm_hour, tmv.tm_min, tmv.tm_sec, q.ms);
  doc["deviceId"] = settings.deviceId;
  doc["timestamp"] = ts;
  // Geçersiz ölçüm null gönderilir (NaN JSON'da geçersizdir)
  if (isnan(q.m.temperatureC)) doc["temperatureC"] = nullptr; else doc["temperatureC"] = roundf(q.m.temperatureC * 100) / 100;
  if (isnan(q.m.ph)) doc["ph"] = nullptr; else doc["ph"] = roundf(q.m.ph * 1000) / 1000;
  if (isnan(q.m.tdsPpm)) doc["tdsPpm"] = nullptr; else doc["tdsPpm"] = roundf(q.m.tdsPpm * 10) / 10;
#if ENABLE_EC
  if (isnan(q.m.ecUsCm)) doc["ecUsCm"] = nullptr; else doc["ecUsCm"] = roundf(q.m.ecUsCm);
#endif
  if (q.rssi == 0) doc["rssi"] = nullptr; else doc["rssi"] = q.rssi;
  doc["batteryV"] = nullptr;
  doc["sequence"] = q.seq;
  doc["firmwareVersion"] = FIRMWARE_VERSION;
  JsonObject st = doc["sensorStatus"].to<JsonObject>();
  addStatus(st, "temperature", q.m.tempStatus);
  addStatus(st, "ph", q.m.phStatus);
  addStatus(st, "tds", q.m.tdsStatus);
#if ENABLE_EC
  addStatus(st, "ec", q.m.ecStatus);
#endif
  String out;
  serializeJson(doc, out);
  return out;
}

static bool sendOne(const Queued& q) {
  if (WiFi.status() != WL_CONNECTED || !timeSynced) return false;
  String body = buildPayload(q);
  if (settings.mode == "mqtt") {
    if (!mqttClient.connected()) return false;
    String topic = "bap/trout/" + settings.deviceId + "/telemetry";
    return mqttClient.publish(topic.c_str(), body.c_str(), false);
  }
  if (!settings.httpUrl.length() || !tlsConfigured()) return false;
  HTTPClient http;
  http.setTimeout(8000);
  if (!http.begin(tlsClient, settings.httpUrl)) return false;
  http.addHeader("Content-Type", "application/json");
  http.addHeader("X-Device-Key", settings.deviceKey);
  int code = http.POST(body);
  http.end();
  // 201 kaydedildi, 200 yinelenen (zaten var) → ikisi de başarılı; 4xx kalıcı hata → tekrar deneme yok
  if (code == 200 || code == 201) return true;
  if (code == 401 || code == 403 || code == 422) {
    Serial.printf("Sunucu reddetti (%d); olcum atlandi\n", code);
    return true;
  }
  return false;
}

inline void enqueue(const Queued& q) {
  uint16_t idx = (qHead + qCount) % OFFLINE_BUFFER_SIZE;
  if (qCount == OFFLINE_BUFFER_SIZE) {  // tampon doluysa en eski ölçüm düşer
    qHead = (qHead + 1) % OFFLINE_BUFFER_SIZE;
    qCount--;
    idx = (qHead + qCount) % OFFLINE_BUFFER_SIZE;
  }
  queue[idx] = q;
  qCount++;
}

inline void telemetryLoop() {
  ensureWifi();
  ensureTime();
  ensureMqtt();
  if (settings.mode == "mqtt") mqttClient.loop();
  // Tampondaki ölçümleri sırayla gönder (döngü başına sınırlı)
  for (int i = 0; i < MAX_FLUSH_PER_LOOP && qCount; i++) {
    if (!sendOne(queue[qHead])) break;
    qHead = (qHead + 1) % OFFLINE_BUFFER_SIZE;
    qCount--;
  }
}

inline void telemetrySubmit(const Measurement& m) {
  if (!timeSynced) {
    Serial.println(F("Saat senkronize degil; olcum gonderilmedi (OLED'de gosteriliyor)"));
    return;
  }
  struct timeval tv;
  gettimeofday(&tv, nullptr);
  Queued q{tv.tv_sec, (uint16_t)(tv.tv_usec / 1000), seqCounter++, m, (int8_t)(WiFi.status() == WL_CONNECTED ? WiFi.RSSI() : 0)};
  if (qCount == 0 && sendOne(q)) return;
  enqueue(q);  // bağlantı yok: sonra gönderilecek
}
