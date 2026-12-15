// MQTT/HTTPS sunucusunun kök sertifikası (PEM). Gizli bilgi DEĞİLDİR; herkese açık bir sertifikadır.
// Kullandığınız broker/sunucunun sertifika zincirinin kök (CA) sertifikasını aşağıya yapıştırın.
// Örn. Let's Encrypt kullanan bir sunucu için "ISRG Root X1"; HiveMQ Cloud, EMQX Cloud vb. için
// sağlayıcının dokümantasyonundaki kök sertifika.
// Boş bırakılırsa TLS bağlantısı KURULMAZ (yalnızca laboratuvar testi için "tls_insecure 1" ile
// sertifika doğrulaması kapatılabilir — sahada kullanmayın).
#pragma once

static const char ROOT_CA_PEM[] = R"PEM(
)PEM";
