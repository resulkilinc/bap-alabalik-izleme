// Kalıcı ayarlar (NVS / Preferences) ve seri port komutları.
// Wi-Fi parolası, cihaz anahtarı ve broker parolası kaynak koda yazılmaz; ilk kurulumda
// seri monitörden (115200 baud) girilir ve cihazın flaş belleğinde saklanır.
#pragma once
#include <Arduino.h>
#include <Preferences.h>
#include "config.h"

struct Settings {
  String wifiSsid, wifiPass;
  String deviceId = "TRT-KM-001";
  String mode = "mqtt";  // "mqtt" veya "http"
  String mqttHost;
  uint16_t mqttPort = 8883;
  String mqttUser, mqttPass;
  String httpUrl;        // https://sunucu/api/v1/telemetry
  String deviceKey;      // HTTP X-Device-Key
  uint16_t intervalS = DEFAULT_INTERVAL_S;
  bool tlsInsecure = false;
  // pH iki nokta kalibrasyonu (V): pH 7.00 ve pH 4.00 tamponlarında ölçülen gerilim
  float phV7 = 1.50f, phV4 = 2.03f;
  // TDS/EC çarpanı (referans çözeltiyle kalibrasyon)
  float tdsK = 1.0f, ecK = 1.0f;
  uint32_t bootCount = 0;
};

inline Settings settings;
inline Preferences prefs;

inline void settingsLoad() {
  prefs.begin("bap", false);
  settings.wifiSsid = prefs.getString("wifi_ssid", "");
  settings.wifiPass = prefs.getString("wifi_pass", "");
  settings.deviceId = prefs.getString("device_id", settings.deviceId);
  settings.mode = prefs.getString("mode", settings.mode);
  settings.mqttHost = prefs.getString("mqtt_host", "");
  settings.mqttPort = prefs.getUShort("mqtt_port", settings.mqttPort);
  settings.mqttUser = prefs.getString("mqtt_user", "");
  settings.mqttPass = prefs.getString("mqtt_pass", "");
  settings.httpUrl = prefs.getString("http_url", "");
  settings.deviceKey = prefs.getString("device_key", "");
  settings.intervalS = prefs.getUShort("interval_s", settings.intervalS);
  settings.tlsInsecure = prefs.getBool("tls_insecure", false);
  settings.phV7 = prefs.getFloat("ph_v7", settings.phV7);
  settings.phV4 = prefs.getFloat("ph_v4", settings.phV4);
  settings.tdsK = prefs.getFloat("tds_k", settings.tdsK);
  settings.ecK = prefs.getFloat("ec_k", settings.ecK);
  settings.bootCount = prefs.getUInt("boot_count", 0) + 1;
  prefs.putUInt("boot_count", settings.bootCount);
}

inline void settingsPrintHelp() {
  Serial.println(F("Komutlar:"));
  Serial.println(F("  show                         ayarlari goster (parolalar gizli)"));
  Serial.println(F("  set <anahtar> <deger>        wifi_ssid, wifi_pass, device_id, mode (mqtt|http),"));
  Serial.println(F("                               mqtt_host, mqtt_port, mqtt_user, mqtt_pass,"));
  Serial.println(F("                               http_url, device_key, interval_s, tls_insecure (0|1),"));
  Serial.println(F("                               tds_k, ec_k"));
  Serial.println(F("  cal ph7 | cal ph4            prob tampon cozeltideyken pH kalibrasyon noktasi kaydet"));
  Serial.println(F("  reboot                       yeniden baslat"));
}

inline void settingsShow() {
  auto mask = [](const String& s) { return s.length() ? String("***") : String("(bos)"); };
  Serial.printf("device_id=%s mode=%s interval_s=%u fw=%s boot=%lu\n", settings.deviceId.c_str(), settings.mode.c_str(), settings.intervalS, FIRMWARE_VERSION, (unsigned long)settings.bootCount);
  Serial.printf("wifi_ssid=%s wifi_pass=%s\n", settings.wifiSsid.c_str(), mask(settings.wifiPass).c_str());
  Serial.printf("mqtt_host=%s mqtt_port=%u mqtt_user=%s mqtt_pass=%s tls_insecure=%d\n", settings.mqttHost.c_str(), settings.mqttPort, settings.mqttUser.c_str(), mask(settings.mqttPass).c_str(), settings.tlsInsecure);
  Serial.printf("http_url=%s device_key=%s\n", settings.httpUrl.c_str(), mask(settings.deviceKey).c_str());
  Serial.printf("ph_v7=%.4f ph_v4=%.4f tds_k=%.3f ec_k=%.3f\n", settings.phV7, settings.phV4, settings.tdsK, settings.ecK);
}

float sensorsPhVoltage();  // sensors.h

inline void settingsHandleSerial() {
  static String line;
  while (Serial.available()) {
    char c = (char)Serial.read();
    if (c == '\r') continue;
    if (c != '\n') {
      if (line.length() < 300) line += c;
      continue;
    }
    String cmd = line;
    line = "";
    cmd.trim();
    if (!cmd.length()) continue;
    if (cmd == "show") {
      settingsShow();
    } else if (cmd == "reboot") {
      ESP.restart();
    } else if (cmd == "cal ph7" || cmd == "cal ph4") {
      float v = sensorsPhVoltage();
      if (cmd == "cal ph7") { settings.phV7 = v; prefs.putFloat("ph_v7", v); }
      else { settings.phV4 = v; prefs.putFloat("ph_v4", v); }
      Serial.printf("Kaydedildi: %s = %.4f V\n", cmd.c_str() + 4, v);
    } else if (cmd.startsWith("set ")) {
      int sp = cmd.indexOf(' ', 4);
      if (sp < 0) { Serial.println("Kullanim: set <anahtar> <deger>"); continue; }
      String key = cmd.substring(4, sp);
      String val = cmd.substring(sp + 1);
      if (key == "mqtt_port" || key == "interval_s") prefs.putUShort(key.c_str(), (uint16_t)val.toInt());
      else if (key == "tls_insecure") prefs.putBool(key.c_str(), val == "1");
      else if (key == "tds_k" || key == "ec_k") prefs.putFloat(key.c_str(), val.toFloat());
      else if (key == "wifi_ssid" || key == "wifi_pass" || key == "device_id" || key == "mode" || key == "mqtt_host" ||
               key == "mqtt_user" || key == "mqtt_pass" || key == "http_url" || key == "device_key")
        prefs.putString(key.c_str(), val);
      else { Serial.println("Bilinmeyen anahtar"); continue; }
      Serial.printf("%s kaydedildi. Etkin olmasi icin: reboot\n", key.c_str());
    } else {
      settingsPrintHelp();
    }
  }
}
