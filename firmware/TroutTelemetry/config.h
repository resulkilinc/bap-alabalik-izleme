// ─────────────────────────────────────────────────────────────────────────────
// Donanım pinleri ve sabitler — kendi bağlantınıza göre düzenleyin.
// Ağ bilgileri (Wi-Fi, sunucu, anahtarlar) KAYNAK KODDA DEĞİL, cihazın kalıcı
// belleğinde (NVS) tutulur ve seri port komutlarıyla girilir (README'ye bakın).
// ─────────────────────────────────────────────────────────────────────────────
#pragma once

#define FIRMWARE_VERSION "1.0.0"

// I2C (ADS1115 ve OLED) — ESP32-S3 için örnek pinler; sizin devrenizde farklıysa değiştirin
#define PIN_I2C_SDA 8
#define PIN_I2C_SCL 9

// DS18B20 / metal problu sıcaklık sensörü (DATA hattına 4,7 kΩ pull-up)
#define PIN_ONEWIRE 10

// Buzzer (0 = kullanılmıyor)
#define PIN_BUZZER 13

// ADS1115 kanalları
#define ADS_CH_PH 0
#define ADS_CH_TDS 1
#define ADS_CH_EC 2          // EC sensörü bağlı değilse ENABLE_EC 0 yapın
#define ENABLE_EC 1
#define ENABLE_OLED 1        // SSD1306 128x64 I2C (0x3C)

// Ölçüm ortalaması
#define ADC_SAMPLES 12

// Telemetri
#define DEFAULT_INTERVAL_S 5      // 5–10 sn önerilir; NVS'ten "interval_s" ile değiştirilebilir
#define MIN_INTERVAL_S 2
#define OFFLINE_BUFFER_SIZE 180   // bağlantı yokken saklanan ölçüm sayısı (5 sn × 180 = 15 dk)
#define MAX_FLUSH_PER_LOOP 8      // yeniden bağlanınca her döngüde gönderilecek en fazla tamponlu ölçüm

// Yerel (OLED/buzzer) uyarı eşikleri — yalnızca sahadaki sesli uyarı için.
// Asıl alarm motoru sunucudadır ve eşikleri web panelinden yönetilir.
#define LOCAL_TEMP_MAX 20.0f
#define LOCAL_PH_MIN 6.0f
#define LOCAL_PH_MAX 8.5f
