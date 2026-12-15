#!/usr/bin/env bash
# Yerel test için kendi imzalı CA + sunucu sertifikası ve broker kullanıcıları üretir.
# Üretimde Let's Encrypt veya yönetilen bir broker (HiveMQ Cloud, EMQX Cloud vb.) önerilir.
set -euo pipefail
cd "$(dirname "$0")"
mkdir -p certs
HOST="${1:-localhost}"
openssl req -x509 -newkey rsa:2048 -nodes -days 825 -subj "/CN=BAP Yerel CA" -keyout certs/ca.key -out certs/ca.crt
openssl req -newkey rsa:2048 -nodes -subj "/CN=${HOST}" -keyout certs/server.key -out certs/server.csr
printf "subjectAltName=DNS:%s,DNS:localhost,IP:127.0.0.1\n" "$HOST" > certs/san.ext
openssl x509 -req -in certs/server.csr -CA certs/ca.crt -CAkey certs/ca.key -CAcreateserial -days 825 -extfile certs/san.ext -out certs/server.crt
chmod 644 certs/*.crt certs/server.key
echo "Broker kullanıcıları oluşturuluyor (parolalar sorulacak)…"
: > passwd
docker run --rm -v "$PWD/passwd:/passwd" eclipse-mosquitto:2 mosquitto_passwd -b /passwd ingest "$(openssl rand -hex 16 | tee /dev/stderr)"
echo "Yukarıdaki parolayı .env içinde MQTT_PASSWORD olarak kaydedin."
echo "Cihaz kullanıcısı eklemek için:"
echo "  docker run --rm -it -v \"$PWD/passwd:/passwd\" eclipse-mosquitto:2 mosquitto_passwd /passwd TRT-KM-001"
echo "ESP32'nin ca_cert.h dosyasına certs/ca.crt içeriğini yapıştırın; sunucu için MQTT_CA_FILE=infra/mosquitto/certs/ca.crt"
