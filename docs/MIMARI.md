# Teknik mimari

## Bileşenler

| Bileşen | Teknoloji | Sorumluluk |
|---|---|---|
| `packages/shared` | TypeScript, zod | Veri sözleşmesi ve doğrulama, eşik ayar şeması, alarm motoru (saf fonksiyon), risk özeti, bağlantı durumu, İstanbul saat biçimleri, demo üreticisi, seyreltme, CSV kaçışlama |
| `apps/server` | Node.js 20+, Fastify 5, Drizzle ORM, PostgreSQL 16 (geliştirmede PGlite), MQTT.js | HTTP ve MQTT ile veri alma, cihaz yetkisi, hız sınırı, çift kayıt önleme, kalıcı kayıt, alarm üretimi, bağlantı denetimi, SSE yayını, geçmiş/CSV API'si |
| `apps/web` | Next.js 16 (App Router), React 19, Tailwind 4, ECharts 6, React Three Fiber, Framer Motion | Panel, geçmiş, alarmlar, ayarlar, hakkında, sunum modu, 3B sahne |
| `firmware/TroutTelemetry` | Arduino-ESP32 3.x | Sensör okuma, NTP, MQTT/TLS veya HTTPS gönderim, çevrimdışı tampon |

## Veri akışı

1. ESP32 her 5 sn'de (ayarlanabilir) ölçüm alır, UTC zaman damgası ve artan `sequence` ile JSON üretir.
2. MQTT (`bap/trout/{id}/telemetry`, QoS 1, TLS) veya HTTPS POST ile gönderir. Bağlantı yoksa RAM'deki 180 ölçümlük halka tampona alır.
3. Sunucu: zod doğrulaması → cihaz yetkisi (HTTP: `X-Device-Key`; MQTT: broker ACL + topic/deviceId eşleşmesi + izinli cihaz listesi) → cihaz başına hız sınırı → yinelenen kayıt kontrolü → `telemetry` tablosu.
4. Ölçüm zaman sırasında en yeni ise alarm motoru ilerler; olaylar `alerts` tablosuna yazılır. Aynı cihazın mesajları sıraya alınır (yarış durumu yok).
5. Olay yolu (`Bus`) yeni ölçüm, alarm, ayar ve cihaz durumunu SSE abonelerine iletir (ölçüm → panel < 1 sn, testle doğrulanır).
6. Bağlantı denetçisi 5 sn'de bir çalışır: süre aşılınca “Bağlantı kesildi” alarmı açar, veri gelince kapatır.

## Yeniden başlatma ve veri kaybı

- Sunucu yeniden başlayınca her cihazın son 2 saatlik verisi ve açık alarmları veritabanından okunup alarm durumu kurulur; yinelenen alarm açılmaz.
- MQTT oturumu `clean: false` + QoS 1: sunucu kısa süre kapalıyken broker mesajları saklar (broker yapılandırmasına bağlı).
- Cihaz tarafında 15 dakikalık tampon; geç gelen ölçümler kaydedilir ama son görülme zamanını geri almaz ve alarm motorunu ilerletmez.

## Ön yüz performansı

- Veri deposu `useSyncExternalStore` ile seçici abonelik kullanır; her telemetri mesajında yalnızca ilgili bileşenler yeniden çizilir. Ölçüm tamponu 2 saatle sınırlıdır.
- ECharts ve three.js ayrı paketlerdedir; grafik ekrana girince ve tarayıcı boştayken, 3B sahne etkileşim sonrası yüklenir.
- Sahne: tek `InstancedMesh` ile tüm balıklar (tek çizim çağrısı), kuyruk hareketi vertex shader'da, sürü hareketi basit boids. Mobilde 9 balık/90 kabarcık ve düşük DPR. Sekme gizliyken veya sahne ekrandan çıkınca döngü durur. `prefers-reduced-motion`'da tek kare çizilir. Yazılım tabanlı WebGL veya WebGL yoksa statik görsel.
- Yazı tipleri yerel ve önyüklenir; içerik veri hazır olunca bir kerede yerleşir (CLS ≈ 0).

## API özeti

| Yöntem | Yol | Yetki | Açıklama |
|---|---|---|---|
| GET | `/api/v1/health` | – | Sağlık, veritabanı ve MQTT durumu |
| POST | `/api/v1/telemetry` | X-Device-Key | Ölçüm gönderimi |
| GET | `/api/v1/devices` | – | Cihaz listesi |
| PUT | `/api/v1/devices/:kod` | Yönetici | Ad/konum |
| GET | `/api/v1/devices/:kod/recent?minutes=120` | – | Son ham ölçümler |
| GET | `/api/v1/telemetry/series?device&parameter&from&to&maxPoints` | – | Ham veya kovalara bölünmüş seri + veri boşlukları |
| GET | `/api/v1/telemetry.csv?device&from&to` | – | CSV (akış, en fazla 90 gün) |
| GET | `/api/v1/alerts?device&from&to&parameter&severity&status&limit` | – | Alarm geçmişi |
| POST | `/api/v1/alerts/:id/ack` | Yönetici | Alarm onayı |
| GET/PUT | `/api/v1/settings/:kod` | PUT: Yönetici | Eşikler |
| GET/POST | `/api/v1/calibrations` | POST: Yönetici | Kalibrasyon kayıtları |
| GET | `/api/v1/stream?device=` | – | SSE: `telemetry`, `alert`, `settings`, `device` olayları |

Zaman parametreleri UTC epoch milisaniyedir. Arayüz tüm saatleri Europe/Istanbul (TSİ, UTC+3) olarak gösterir.
