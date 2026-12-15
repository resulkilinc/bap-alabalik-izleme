# Alabalık Su Kalitesi İzleme ve Erken Uyarı Sistemi

**Kahramanmaraş alabalık yetiştiriciliğinde düşük maliyetli IoT tabanlı sürekli su kalitesi izleme ve erken uyarı sistemi.**
Kahramanmaraş Sütçü İmam Üniversitesi, Bilgisayar Mühendisliği. BAP destekli lisans araştırma projesi (LAP).
Araştırmacı: Resul Kılınç. Danışman: Doç. Dr. Abdullah Çalışkan.

ESP32-S3 tabanlı ölçüm istasyonu su sıcaklığı, pH ve TDS (isteğe bağlı EC) değerlerini 5–10 saniyede bir gönderir.
Bu depo; veri alma servisini, veritabanını, gerçek zamanlı web panelini, alarm motorunu, sunum modunu ve ESP32 telemetri firmware'ini içerir.

![Ana sayfa](docs/screenshots/ana-sayfa.png)

| Canlı panel | Mobil | Sunum modu |
|---|---|---|
| ![Panel](docs/screenshots/panel-masaustu.png) | ![Mobil](docs/screenshots/panel-mobil.png) | ![Sunum](docs/screenshots/sunum-modu.png) |

Geçmiş ve alarm ekranları: [geçmiş](docs/screenshots/gecmis.png) · [alarmlar](docs/screenshots/alarmlar.png)

Ekran görüntüleri 15 Aralık 2026’da **demo modunda** alındı. Ölçüm istasyonu henüz bu panele bağlı değildir; bağlandığında aynı ekranlar gerçek sıcaklık, pH ve TDS değerini gösterir. Mor “Demo veri” rozeti sanal veriyi ayırır.

> **Bilimsel kapsam.** Sistem izleme ve erken uyarı sağlar, teşhis koymaz. Çözünmüş oksijen (DO) bu sürümde ölçülmez ve panelde gösterilmez.
> TDS tek başına “su kirli” veya “balık hasta” anlamına gelmez; tesisin kendi başlangıç değerine göre değişimi izlenir.
> Varsayılan eşikler bilgi amaçlı başlangıç referanslarıdır; tesis, su kaynağı, stok yoğunluğu ve uzman değerlendirmesine göre düzenlenmelidir.

---

## İçindekiler

1. [Mimari](#mimari)
2. [Hızlı başlangıç (yalnızca demo)](#hızlı-başlangıç-yalnızca-demo)
3. [Tam kurulum (gerçek cihaz)](#tam-kurulum-gerçek-cihaz)
4. [Ortam değişkenleri](#ortam-değişkenleri)
5. [Veritabanı](#veritabanı)
6. [ESP32 → sunucu: MQTT ve HTTP](#esp32--sunucu-mqtt-ve-http)
7. [Demo modu](#demo-modu)
8. [Alarm motoru](#alarm-motoru)
9. [Test](#test)
10. [Dağıtım (deploy)](#dağıtım-deploy)
11. [Güvenlik](#güvenlik)
12. [Sorun giderme](#sorun-giderme)
13. [Lisanslar](#lisanslar)

---

## Mimari

```
Sensörler (sıcaklık, pH, TDS, EC)
   │  ADS1115 (16 bit) + 1-Wire
   ▼
ESP32-S3  ── firmware/TroutTelemetry ── NTP, çevrimdışı tampon, yeniden bağlanma
   │  Wi-Fi
   ├── MQTT/TLS  bap/trout/{deviceId}/telemetry ──► MQTT broker (Mosquitto, HiveMQ…)
   └── HTTPS POST /api/v1/telemetry (X-Device-Key)        │
                                                         ▼
                         apps/server  (Node.js + Fastify, sürekli çalışan servis)
                         ├── doğrulama (zod) → cihaz yetkisi → hız sınırı → çift kayıt önleme
                         ├── PostgreSQL (Drizzle ORM)  devices, telemetry, alerts, calibrations, settings
                         ├── alarm motoru (süre şartı + histerezis) + bağlantı denetçisi
                         └── canlı yayın: Server-Sent Events  /api/v1/stream
                                                         │
                                                         ▼
                         apps/web  (Next.js 16 + React 19 + Tailwind 4)
                         panel, geçmiş, alarmlar, ayarlar, sunum modu, 3B sualtı sahnesi
```

| Klasör | İçerik |
|---|---|
| `packages/shared` | Veri sözleşmesi (zod), alarm motoru, risk özeti, bağlantı durumu, demo üreticisi, seyreltme, saat biçimleri. Sunucu ve web aynı kodu kullanır. |
| `apps/server` | Fastify API, MQTT abonesi, SSE, PostgreSQL/PGlite, göçler, cihaz simülatörü |
| `apps/web` | Next.js arayüzü, React Three Fiber sahnesi, ECharts grafikleri, Playwright E2E testleri |
| `firmware/TroutTelemetry` | ESP32-S3 telemetri firmware'i (MQTT/TLS veya HTTPS) |
| `infra/` | Yerel PostgreSQL + TLS'li Mosquitto (docker compose) |
| `docs/` | Ayrıntılı mimari, ESP32 bağlantı rehberi, ekran görüntüleri |

Ayrıntı: [docs/MIMARI.md](docs/MIMARI.md) · ESP32: [docs/ESP32.md](docs/ESP32.md)

**Mevcut firmware hakkında:** Proje klasöründeki `firmware/` (üst klasör) altındaki sketch'ler donanım testleridir (TDS'yi seri porta `V:…,TDS:…` biçiminde yazar). Bunlara dokunulmamıştır. Ağ üzerinden telemetri gönderen birleşik firmware bu depodaki `firmware/TroutTelemetry` klasöründedir.

---

## Hızlı başlangıç (yalnızca demo)

Gereken: **Node.js 20.11+** (22 önerilir).

```bash
cd "web site"
npm install
npm run dev:web
```

Tarayıcıda <http://localhost:3000> açın. API adresi tanımlı olmadığı için panel **demo modunda** çalışır; ekranda her yerde mor “Demo veri” rozeti görünür.

---

## Tam kurulum (gerçek cihaz)

1. Bağımlılıkları kurun: `npm install`
2. Ortam dosyalarını oluşturun:
   ```bash
   cp .env.example .env
   cp apps/web/.env.example apps/web/.env.local
   ```
3. `.env` içinde en azından şunları doldurun:
   - `DEVICE_KEYS=TRT-KM-001:<openssl rand -hex 24 çıktısı>`
   - `ADMIN_TOKEN=<openssl rand -hex 24 çıktısı>`
   - `DATABASE_URL` (boş bırakılırsa geliştirmede gömülü PGlite kullanılır; üretimde PostgreSQL zorunlu)
4. (İsteğe bağlı) PostgreSQL ve TLS'li MQTT'yi yerelde başlatın:
   ```bash
   ./infra/mosquitto/setup.sh            # sertifika + broker kullanıcısı
   POSTGRES_PASSWORD=guclu-parola docker compose up -d
   # .env: DATABASE_URL=postgres://bap:guclu-parola@localhost:5432/bap_alabalik
   #       MQTT_URL=mqtts://localhost:8883  MQTT_USERNAME=ingest  MQTT_PASSWORD=…  MQTT_CA_FILE=infra/mosquitto/certs/ca.crt
   ```
5. Sunucu ve web panelini birlikte başlatın:
   ```bash
   npm run dev          # API :4000 + web :3000
   ```
6. Cihaz olmadan uçtan uca denemek için simülatör (yalnızca test veritabanında, `SIM-` önekli cihazla):
   ```bash
   # .env: DEVICE_KEYS=…,SIM-TRT-001:<anahtar>
   npm run simulate -- --device SIM-TRT-001 --key <anahtar>
   npm run simulate -- --device SIM-TRT-001 --key <anahtar> --hot        # alarm senaryosu
   npm run simulate -- --device SIM-TRT-001 --key <anahtar> --count 10   # 10 ölçümden sonra kesinti
   ```
7. ESP32'yi bağlayın: [docs/ESP32.md](docs/ESP32.md)

İlk gerçek ölçüm geldiğinde “Otomatik” modda panel demodan kendiliğinden çıkar ve “Gerçek veri” rozeti görünür.

---

## Ortam değişkenleri

**Arka uç (`.env`)** — tam liste ve açıklamalar `.env.example` dosyasındadır.

| Değişken | Zorunlu | Açıklama |
|---|---|---|
| `DATABASE_URL` | Üretimde | `postgres://…`. Boşsa gömülü PGlite (`./data/pglite`, yalnızca geliştirme) |
| `DATABASE_SSL` | – | Yönetilen veritabanında TLS için `1` |
| `DEVICE_KEYS` | Evet | `CIHAZ:anahtar,CIHAZ2:anahtar2` — HTTP kimlik doğrulaması ve kabul edilen cihaz listesi |
| `ADMIN_TOKEN` | Üretimde | Eşik değiştirme / alarm onayı (≥24 karakter). Varsayılan parola yoktur |
| `CORS_ORIGINS` | Evet | Web panelinin adres(ler)i |
| `MQTT_URL` | – | `mqtts://broker:8883` (üretimde TLS zorunlu) |
| `MQTT_USERNAME` / `MQTT_PASSWORD` / `MQTT_CA_FILE` | – | Broker kimlik bilgileri, özel CA |
| `INGEST_RATE_PER_MIN` | – | Cihaz başına dakikalık ölçüm sınırı (varsayılan 120) |
| `TRUST_PROXY` | – | Ters vekil arkasında `1` |

**Web (`apps/web/.env.local`)**

| Değişken | Açıklama |
|---|---|
| `NEXT_PUBLIC_API_URL` | Arka uç adresi. Herkese açıktır; gizli bilgi içermez. Boşsa yalnızca demo |

---

## Veritabanı

Tablolar sunucu açılışında **otomatik** oluşturulur (`apps/server/src/db/migrations.ts`, `_migrations` tablosuyla bir kez uygulanır).

| Tablo | Amaç |
|---|---|
| `devices` | Cihaz kodu, ad, konum, firmware sürümü, son görülme, durum |
| `telemetry` | Ham ölçümler + `raw_payload` (JSON). `(device_id, ts)` benzersiz |
| `alerts` | Parametre, seviye, ölçülen değer, eşikler, başlangıç/bitiş/onay zamanı, mesaj |
| `calibrations` | Sensör, tarih, referans/ham değer, katsayılar, not |
| `settings` | Cihaz başına eşikler (sıcaklık/pH bantları, TDS başlangıcı ve yüzdeleri, bağlantı ve alarm süreleri) |
| `rejected_payloads` | Reddedilen veriler ve nedenleri (hassas alanlar maskelenir) |

Ham veri silinmez. Uzun aralıklarda grafik için PostgreSQL `date_bin` ile kovalara bölünmüş min/ort/maks döner; 24 saatten uzun aralıklarda her nokta istemciye gönderilmez.
Kalibrasyon kaydı eklemek için: `POST /api/v1/calibrations` (yönetici anahtarı ile).

---

## ESP32 → sunucu: MQTT ve HTTP

**MQTT topic:** `bap/trout/{deviceId}/telemetry` (QoS 1, TLS). Payload'daki `deviceId` topic ile aynı olmalıdır; aksi halde reddedilir.

**HTTP:** `POST /api/v1/telemetry`, başlık `X-Device-Key: <anahtar>`, gövde JSON.

```json
{
  "deviceId": "TRT-KM-001",
  "timestamp": "2026-12-15T16:30:00.000Z",
  "temperatureC": 14.8,
  "ph": 7.24,
  "tdsPpm": 186,
  "ecUsCm": 372,
  "rssi": -61,
  "batteryV": null,
  "sequence": 12540,
  "firmwareVersion": "1.0.0",
  "sensorStatus": { "temperature": "ok", "ph": "ok", "tds": "ok", "ec": "ok" }
}
```

Kurallar (sunucu doğrular):

- `timestamp` saat dilimi içeren ISO-8601 olmalı (UTC `Z` önerilir). 5 dakikadan ileri veya 7 günden eski zaman reddedilir.
- `temperatureC` −5…45, `ph` 0…14, `tdsPpm` 0…5000, `ecUsCm` 0…10000, `rssi` −127…0. NaN/Infinity, metin değer ve bilinmeyen alan reddedilir.
- Okunamayan sensör için değer `null`, `sensorStatus` ilgili alan `"error"` veya `"disconnected"` gönderilir (arayüz bozulmaz, sensör hatası olarak gösterilir). En az bir ölçüm dolu olmalı.
- Aynı cihaz + zaman damgası ya da ±10 dakika içinde aynı `sequence` tekrar gelirse yeni kayıt oluşturulmaz (`200 duplicate`).

HTTP yanıtları: `201` kaydedildi, `200` yinelenen, `401` anahtar yok/yanlış, `403` anahtar başka cihaza ait, `422` geçersiz veri, `429` çok sık.

Bağlantı durumu (panelde, ayarlardan değiştirilebilir): son veri ≤ 30 sn **Canlı**, 30 sn–2 dk **Gecikmeli**, > 2 dk **Çevrimdışı**. Son değer ekranda kalır ama soluklaştırılır ve “canlı değil, 4 dakika önce” yazar.

---

## Demo modu

- Gerçek cihaz olmadan sitenin tamamı test edilebilir. Üretici zamanın deterministik fonksiyonudur: sıcaklık yumuşak değişir, pH küçük dalgalanır, TDS yavaş trend ve 30 dakikada bir kontrollü sıçrama (+%23) yapar, saatte bir sıcaklık 17 °C'yi geçer (Dikkat alarmı), 30 dakikada bir 50 sn veri gelmez (Gecikmeli).
- Demo verisi **hiçbir zaman veritabanına yazılmaz**; tarayıcıda üretilir. Her ekranda mor “Demo veri” rozeti, CSV dosyalarında `DEMO-SIMULASYON` etiketi bulunur.
- Panelde “Bağlantı kesintisi simüle et” düğmesi çevrimdışı durumunu gösterir.
- Ayarlar › Veri kaynağı: **Otomatik** (gerçek veri varsa gerçek, yoksa demo), **Yalnızca gerçek**, **Yalnızca demo**.

---

## Alarm motoru

`packages/shared/src/alarm.ts` — sunucu ve web aynı kodu kullanır, birim testleriyle doğrulanır.

- Seviyeler: Normal, Dikkat, Kritik, Sensör hatası, Bağlantı kesildi.
- **Süre şartı:** ihlal `alarmPersistSeconds` (varsayılan 60 sn) sürmeden alarm başlamaz; tek ölçümlük sıçrama alarm üretmez.
- **Kapanma:** değer `alarmClearSeconds` boyunca normal kalınca kapanır. **Histerezis:** alarm aktifken çıkış için bant daraltılır (sıcaklık 0,3 °C, pH 0,1, TDS %2).
- Alarmın başlangıç zamanı ihlalin başladığı andır; bitiş ve onay zamanı saklanır. Dikkat→Kritik yükselmesi aynı kayıtta tutulur.
- TDS: evrensel sabit eşik yok. Tesis başlangıç değerine göre ±%15 Dikkat, ±%30 Kritik; ayrıca 5 dakikada %10'dan fazla “ani değişim”. Başlangıç değeri Ayarlar sayfasından (son 30 dakikanın medyanı ile) belirlenebilir.
- Genel durum kartı kural tabanlıdır ve şeffaftır: hangi parametre, kaç dakikadır eşik dışında, değer hangi yönde, son bağlantı ne zaman. Yapay zekâ veya kara kutu puan kullanılmaz.

Varsayılan başlangıç eşikleri: sıcaklık tercih bandı 9–17 °C (kritik <6 veya >20 °C), pH 6,5–8,0 (kritik <6,0 veya >8,5).

---

## Test

```bash
npm run typecheck        # TypeScript (tüm paketler)
npm run lint             # ESLint
npm test                 # Birim + API entegrasyon testleri (Vitest, gömülü PGlite)

# Gerçek PostgreSQL ile entegrasyon testleri:
TEST_DATABASE_URL=postgres://kullanici:parola@localhost:5432/bap_test npm test

# Uçtan uca (Playwright): boş bir test veritabanı gerekir
npm run build --workspace @bap/web     # NEXT_PUBLIC_API_URL=http://localhost:4100 ile derleyin
npx playwright install chromium        # ilk sefer
E2E_DATABASE_URL=postgres://kullanici:parola@localhost:5432/bap_e2e npm run test:e2e
```

Son koşu sonuçları (15.12.2026):

| Paket | Sonuç |
|---|---|
| Birim (veri doğrulama, alarm motoru, bağlantı durumu, risk özeti, saat dilimi, demo, seyreltme, CSV) | 62/62 geçti |
| API entegrasyonu (PGlite **ve** PostgreSQL 16): telemetri, yinelenen kayıt, yetki, geçersiz veri, SSE gecikmesi < 1 sn, alarm aç/kapat, onay, ayarlar, seri, CSV, bağlantı alarmı, CORS, SQL enjeksiyonu, hız sınırı, TLS'li MQTT | 33/33 geçti |
| E2E (Chrome): rotalar, demo, çevrimdışı, ayarlar, tarih filtresi, CSV, alarm filtresi, sunum modu, axe erişilebilirlik, mobil menü, gerçek veri + SSE, alarm oluşturma, geçmiş, gizli bilgi taraması | 14/14 geçti |
| Lighthouse (mobil, 4× CPU yavaşlatma) | Erişilebilirlik 100, SEO 100, CLS ≈ 0 |

---

## Dağıtım (deploy)

Önerilen yapı:

| Bileşen | Öneri | Not |
|---|---|---|
| Web (`apps/web`) | Vercel / Netlify / herhangi bir Node sunucusu | `NEXT_PUBLIC_API_URL=https://api.alanadi` |
| Arka uç (`apps/server`) | Render, Railway, Fly.io veya VPS | **Sürekli çalışan** servis olmalı (MQTT aboneliği). Serverless ortamda çalıştırmayın |
| PostgreSQL | Supabase, Neon veya yönetilen PostgreSQL | `DATABASE_URL`, `DATABASE_SSL=1` |
| MQTT | TLS destekli broker (HiveMQ Cloud, EMQX Cloud, kendi Mosquitto'nuz) | `mqtts://…:8883` |

**Arka uç (Docker):**

```bash
docker build -f apps/server/Dockerfile -t bap-api .
docker run -p 4000:4000 --env-file .env -e NODE_ENV=production bap-api
```

Render/Railway'de Docker yerine: derleme komutu `npm ci && npm run build --workspace @bap/server`, başlatma komutu `node apps/server/dist/index.js`, sağlık kontrolü `/api/v1/health`.

**Web (Vercel):** kök dizin `apps/web`, ortam değişkeni `NEXT_PUBLIC_API_URL`. Arka uçta `CORS_ORIGINS` web adresini içermelidir.

Üretimde sunucu şunları zorunlu kılar: `DATABASE_URL`, en az 24 karakterlik `ADMIN_TOKEN`, MQTT kullanılıyorsa TLS. Bunlar yoksa açılmaz.

---

## Güvenlik

- Cihaz anahtarı (`X-Device-Key`) zamanlamaya dayanıklı karşılaştırma ile doğrulanır; anahtar başka cihaz adına veri gönderemez. MQTT'de topic ↔ `deviceId` eşleşmesi zorunlu; broker ACL ile her cihaz yalnızca kendi topic'ine yazar (`infra/mosquitto/acl`).
- Tarayıcı MQTT'ye bağlanmaz; MQTT kimlik bilgileri yalnızca sunucudadır. Ön yüz paketinde gizli bilgi olmadığı E2E testiyle doğrulanır.
- Payload doğrulaması (zod, `strict`), gövde sınırı 16 KB, MQTT mesajı ≤ 4 KB.
- Hız sınırı: genel 600 istek/dk/IP, cihaz başına `INGEST_RATE_PER_MIN`, CSV 20/dk, SSE 300 eşzamanlı bağlantı.
- CORS yalnızca `CORS_ORIGINS`. Güvenli başlıklar: API'de Helmet (CSP, HSTS üretimde, nosniff…), web'de CSP, X-Frame-Options, Referrer-Policy, Permissions-Policy.
- SQL enjeksiyonu: tüm sorgular parametreli (Drizzle + `$1` parametreleri); sütun adları beyaz listeden.
- XSS: React kaçışlaması; `dangerouslySetInnerHTML` yalnızca sabit tema betiğinde. CSV'de formül enjeksiyonu (`=`, `+`, `-`, `@`) etkisizleştirilir.
- Günlüklerde `Authorization`, `X-Device-Key` maskelenir; reddedilen payload'larda parola/anahtar alanları maskelenir.
- Varsayılan parola yok: `ADMIN_TOKEN` tanımsızsa yönetici işlemleri kapalıdır.
- ESP32'de Wi-Fi/anahtar bilgileri kaynak kodda değil, cihazın NVS belleğinde; TLS sertifika doğrulaması varsayılan olarak açık.

---

## Sorun giderme

| Belirti | Çözüm |
|---|---|
| Panel hep “Demo veri” | `apps/web/.env.local` içinde `NEXT_PUBLIC_API_URL` var mı? Ayarlar › Veri kaynağı “Otomatik” mi? Sunucuda bu cihazdan hiç veri var mı (`GET /api/v1/devices`)? |
| Tarayıcı konsolunda CORS hatası | `.env` → `CORS_ORIGINS` web adresiyle birebir aynı olmalı (protokol ve port dahil) |
| ESP32 `401`/`403` | `DEVICE_KEYS` içindeki anahtar ve `deviceId` cihazda `set device_key`/`set device_id` ile aynı mı? |
| ESP32 `422` | Sunucu `details` alanında nedeni yazar; seri monitörde payload'ı kontrol edin. `rejected_payloads` tablosuna bakın |
| ESP32 “Saat senkronize değil” | Wi-Fi'nin internete (NTP, UDP 123) çıkışı olmalı |
| MQTT bağlanmıyor (`-2`, `-4`) | `ca_cert.h` doğru kök sertifikayı içeriyor mu, port 8883 açık mı, kullanıcı/parola doğru mu? |
| Değerler geliyor ama alarm yok | Alarm süre şartı (varsayılan 60 sn) dolmalı. Geç gelen (tamponlanmış) eski veriler kaydedilir ama alarm motorunu ilerletmez |
| Grafikte gri alanlar | O aralıkta cihazdan veri gelmemiştir (veri boşluğu). Mor alanlar: veri gelmiş ama sensör değeri geçersiz (sensör hatası) |
| 3B sahne görünmüyor | WebGL yok veya yazılım tabanlı sürücü algılandı; statik görsel gösterilir (bilerek). “Hareketi azalt” ayarında animasyon durur |

---

## Lisanslar

Proje kodu: proje sahibinin tercihine bağlıdır (henüz bir lisans dosyası eklenmedi). Kullanılan açık kaynak bileşenler ve lisansları: [LICENSES.md](LICENSES.md).
3B alabalık modeli, kabarcıklar, ışık huzmeleri ve tüm görseller bu proje için **kodla (procedural) üretilmiştir**; harici model, doku veya fotoğraf kullanılmamıştır. Üniversite logosu kullanılmamıştır.
