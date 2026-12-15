# TroutTelemetry — ESP32-S3 telemetri firmware'i

Kurulum, pin ayarı, seri port komutları, kalibrasyon ve doğrulama listesi: [../../docs/ESP32.md](../../docs/ESP32.md)

Kısaca:
1. `config.h` → pinleri kendi devrenize göre ayarlayın.
2. `ca_cert.h` → broker/sunucu kök sertifikasını yapıştırın.
3. Yükleyin; seri monitörde (115200) `set wifi_ssid …`, `set wifi_pass …`, `set device_id TRT-KM-001`, `set mode mqtt`, `set mqtt_host …`, `set mqtt_user …`, `set mqtt_pass …`, `reboot`.
