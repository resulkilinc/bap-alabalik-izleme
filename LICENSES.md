# Üçüncü taraf bileşenler ve lisansları

Bu projede kullanılan tüm açık kaynak bileşenler izin verici lisanslıdır. Üretim bağımlılık ağacının (npm, 177 paket) lisans dağılımı: MIT 133, Apache-2.0 12, ISC 9, BSD-3-Clause 9, 0BSD 8, OFL-1.1 2, CC-BY-4.0 1 (caniuse-lite, tarayıcı uyumluluk verisi), LGPL-3.0 (sharp/libvips — Next.js'in isteğe bağlı görsel optimizasyonu; dinamik bağlı ikili, proje kodunu etkilemez).

## Doğrudan kullanılan başlıca bileşenler

| Bileşen | Sürüm | Lisans | Kullanım |
|---|---|---|---|
| Next.js | 16.5 | MIT | Web uygulaması |
| React / React DOM | 19.3 | MIT | Arayüz |
| Tailwind CSS | 4.3 | MIT | Stil |
| three.js | 0.187 | MIT | 3B sahne |
| @react-three/fiber | 9.8 | MIT | React için three.js |
| Apache ECharts | 6.1 | Apache-2.0 | Grafikler |
| Framer Motion | 15.0 | MIT | Sayfa ve akış animasyonları |
| Lucide | 1.92 | ISC | İkonlar |
| Zod | 4.6 | MIT | Veri doğrulama |
| Fastify (+ cors, helmet, rate-limit) | 5.12 | MIT | API sunucusu |
| Drizzle ORM | 0.45 | Apache-2.0 | Veritabanı erişimi |
| node-postgres (pg) | 8.23 | MIT | PostgreSQL sürücüsü |
| PGlite | 0.6 | Apache-2.0 | Geliştirme/test için gömülü PostgreSQL |
| MQTT.js | 5.18 | MIT | MQTT istemcisi |
| Schibsted Grotesk | 5.3 (fontsource) | SIL OFL 1.1 | Başlık yazı tipi (`apps/web/public/fonts`) |
| Atkinson Hyperlegible Next | 5.3 (fontsource) | SIL OFL 1.1 | Gövde yazı tipi (`apps/web/public/fonts`) |

Yazı tipi lisans metinleri: `apps/web/public/fonts/*-OFL.txt`.

## Geliştirme araçları (dağıtıma girmez)

TypeScript (Apache-2.0), ESLint (MIT), typescript-eslint (MIT), Prettier (MIT), Vitest (MIT), Playwright (Apache-2.0), axe-core (MPL-2.0, yalnızca testte), tsx / tsup (MIT), Aedes (MIT, testte MQTT broker).

## ESP32 firmware kütüphaneleri

| Kütüphane | Lisans |
|---|---|
| Arduino-ESP32 çekirdeği | LGPL-2.1 |
| PubSubClient (Nick O'Leary) | MIT |
| ArduinoJson (Benoît Blanchon) | MIT |
| OneWire | MIT benzeri (Paul Stoffregen) |
| DallasTemperature | LGPL-2.1 |
| Adafruit ADS1X15, SSD1306, GFX | BSD |

## Görsel varlıklar

3B alabalık modeli, kabarcıklar, ışık huzmeleri, nehir yatağı taşları, logo işareti ve statik yedek görsel bu proje için **kodla üretilmiştir** (`apps/web/src/components/three/*`, `Wordmark.tsx`). Harici model, doku, fotoğraf veya kurum logosu kullanılmamıştır; ek lisans gerekmez.
