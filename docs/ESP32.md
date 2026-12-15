# ESP32-S3'ü web paneline bağlama

Firmware: [`firmware/TroutTelemetry`](../firmware/TroutTelemetry). Proje klasörünüzdeki mevcut test sketch'lerine (`BAP/firmware/…`) dokunulmamıştır.

## 1. Dosya yapısı

| Dosya | İçerik | Değiştirmeniz gerekir mi? |
|---|---|---|
| `TroutTelemetry.ino` | Ana döngü, OLED, yerel buzzer | Hayır |
| `config.h` | **Pinler**, ADS1115 kanalları, ölçüm aralığı, tampon boyu | **Evet — kendi devrenize göre** |
| `sensors.h` | Sensör okuma ve kalibrasyon formülleri | Kendi test edilmiş okuma kodunuz varsa buraya taşıyın |
| `telemetry.h` | Wi-Fi, NTP, MQTT/TLS, HTTPS, çevrimdışı tampon, yeniden bağlanma | Hayır |
| `settings.h` | NVS'te saklanan ayarlar ve seri komutlar | Hayır |
| `ca_cert.h` | Broker/sunucunun kök sertifikası (herkese açık, gizli değil) | **Evet** |

> Sensör okuma ve kalibrasyon katmanı (`sensors.h`) ile gönderim katmanı (`telemetry.h`) ayrıdır. Elinizde çalışan, kalibre edilmiş bir okuma kodu varsa yalnızca `sensorsRead()` fonksiyonunun içini onunla değiştirin; telemetri katmanı `Measurement` yapısını kullanır.

## 2. Kütüphaneler (Arduino IDE › Kütüphane Yöneticisi)

- PubSubClient (Nick O'Leary)
- ArduinoJson 7.x
- OneWire, DallasTemperature
- Adafruit ADS1X15
- Adafruit SSD1306 ve Adafruit GFX (OLED kullanılıyorsa)

Kart: **ESP32S3 Dev Module** (esp32 çekirdeği 3.x). PSRAM: “QSPI PSRAM” (N8R2).

## 3. Pinleri kontrol edin (`config.h`)

Varsayılanlar örnektir: I2C SDA 8 / SCL 9, DS18B20 veri 10 (4,7 kΩ pull-up), buzzer 13, ADS1115 A0 = pH, A1 = TDS, A2 = EC.
Devreniz farklıysa düzeltin. EC sensörü takılı değilse `ENABLE_EC 0`, OLED yoksa `ENABLE_OLED 0`.

## 4. Yükleyin ve seri monitörden yapılandırın

Seri monitör 115200 baud, satır sonu “Newline”. Wi-Fi parolası ve anahtarlar **kaynak koda yazılmaz**; cihazın kalıcı belleğine kaydedilir:

```
set wifi_ssid TesisWiFi
set wifi_pass ********
set device_id TRT-KM-001
set interval_s 5

# MQTT (önerilen)
set mode mqtt
set mqtt_host broker.alanadiniz.com
set mqtt_port 8883
set mqtt_user TRT-KM-001
set mqtt_pass ********

# veya HTTPS
set mode http
set http_url https://api.alanadiniz.com/api/v1/telemetry
set device_key <sunucudaki DEVICE_KEYS ile aynı anahtar>

show
reboot
```

TLS: `ca_cert.h` içine broker/sunucu kök sertifikasını yapıştırın. Yerel Mosquitto için `infra/mosquitto/certs/ca.crt`. Yalnızca laboratuvarda geçici olarak `set tls_insecure 1` ile doğrulama kapatılabilir; sahada kullanmayın.

## 5. pH kalibrasyonu

Probu pH 7,00 tamponuna koyun, değer oturunca `cal ph7`; durulayıp pH 4,00 tamponuna koyun, `cal ph4`. Değerler NVS'e kaydedilir ve yeniden başlatmada korunur.
TDS/EC için referans çözeltiyle ölçüp çarpanı `set tds_k 1.04` / `set ec_k 0.98` biçiminde girin. Kalibrasyonu panelde göstermek için sunucuya kayıt ekleyin:

```bash
curl -X POST https://api.alanadiniz.com/api/v1/calibrations \
  -H "Authorization: Bearer $ADMIN_TOKEN" -H "Content-Type: application/json" \
  -d '{"device":"TRT-KM-001","sensorType":"ph","performedAt":1797350000000,"referenceValue":7.0,"rawValue":1.512,"notes":"pH 4.00 ve 7.00 tampon"}'
```

## 6. Davranış

- Saat NTP ile senkronize olmadan ölçüm gönderilmez (OLED'de gösterilir).
- Wi-Fi veya broker koparsa 2 sn'den başlayıp 60 sn'ye kadar artan aralıklarla yeniden bağlanır; ESP32 yeniden başlarsa kendiliğinden bağlanır.
- Bağlantı yokken son 180 ölçüm (5 sn aralıkla 15 dk) tamponda tutulur, bağlantı gelince sırayla ve döngü başına en fazla 8 adet gönderilir. Tampon dolarsa en eski ölçüm düşer.
- Sunucu 401/403/422 dönerse ölçüm tekrar denenmez (kalıcı hata); 5xx ve ağ hatalarında tekrar denenir.
- Okunamayan sensör `null` + `sensorStatus: "error"/"disconnected"` olarak gönderilir.
- Sıra numarası açılış sayısıyla ötelenir (yeniden başlatmada çakışmaz).

## 7. Kesin payload

```json
{
  "deviceId": "TRT-KM-001",
  "timestamp": "2026-12-15T16:30:00.060Z",
  "temperatureC": 14.83,
  "ph": 7.241,
  "tdsPpm": 186.4,
  "ecUsCm": 372,
  "rssi": -61,
  "batteryV": null,
  "sequence": 12540,
  "firmwareVersion": "1.0.0",
  "sensorStatus": { "temperature": "ok", "ph": "ok", "tds": "ok", "ec": "ok" }
}
```

Bu çıktı firmware'in `buildPayload()` fonksiyonundan alınmış ve sunucu doğrulamasından geçtiği kontrol edilmiştir.

## 8. Doğrulama listesi (gerçek cihazla)

- [ ] Seri monitörde “NTP saati senkronize” ve “MQTT bagli” (veya HTTP 201) görünüyor
- [ ] `GET /api/v1/devices` cihazı ve `lastSeenAt` değerini gösteriyor
- [ ] Panelde “Gerçek veri” rozeti ve “Canlı” durumu var; değerler 5 sn'de bir güncelleniyor
- [ ] ESP32'nin fişi çekilince 30 sn sonra “Gecikmeli”, 2 dk sonra “Çevrimdışı” ve “Bağlantı kesildi” alarmı
- [ ] Yeniden takılınca kendiliğinden bağlanıyor, tampondaki ölçümler geçmiş grafiğinde görünüyor
- [ ] pH probu çıkarılınca (veya ADS1115 kablosu) panel sensör hatası gösteriyor, arayüz bozulmuyor
- [ ] Probu ılık suya koyunca 60 sn sonra sıcaklık “Dikkat” alarmı oluşuyor

> Not: Bu firmware, geliştirme ortamında Arduino/ESP32 derleyicisine erişim olmadığı için gerçek kart üzerinde derlenmedi. C++ kodu sahte (mock) Arduino başlıklarıyla `g++ -Wall -Wextra` altında hatasız derlendi; JSON çıktısı ve çevrimdışı tampon davranışı birim olarak çalıştırılıp doğrulandı. İlk yüklemede Arduino IDE derleme uyarılarını kontrol edin.
