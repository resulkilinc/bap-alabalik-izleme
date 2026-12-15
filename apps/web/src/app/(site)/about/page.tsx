import type { Metadata } from "next";

export const metadata: Metadata = { title: "Proje ve yöntem" };

const HARDWARE = [
  ["ESP32-S3-N8R2", "Wi-Fi'li çift çekirdekli mikrodenetleyici; ölçüm, kalibrasyon hesabı ve iletim"],
  ["ADS1115", "16 bit harici ADC; pH ve TDS analog sinyallerini ESP32'nin dahili ADC'sinden daha kararlı okur"],
  ["DFRobot Gravity pH (SEN0161-V2)", "BNC bağlantılı pH elektrodu ve analog kart; 0–14 pH"],
  ["TDS Meter V1.0", "İletkenlik tabanlı çözünmüş katı tahmini; sıcaklık düzeltmesi ile ppm"],
  ["DFRobot DFR0300", "Elektriksel iletkenlik (EC) sensörü; µS/cm"],
  ["Metal problu sıcaklık sensörü", "Su geçirmez dijital sıcaklık ölçümü; TDS/EC sıcaklık düzeltmesinde de kullanılır"],
  ["OLED, buzzer, IP67 kutu", "Sahada anlık değer gösterimi, sesli uyarı ve elektronik koruması"],
] as const;

export default function AboutPage() {
  return (
    <article className="mx-auto max-w-[1100px] px-4 py-10 sm:px-6 sm:py-14">
      <header className="max-w-3xl">
        <h1 className="text-4xl font-bold sm:text-5xl">Alabalık havuzlarında sürekli su kalitesi izleme</h1>
        <p className="mt-5 text-lg text-mist">
          Kahramanmaraş alabalık yetiştiriciliğinde düşük maliyetli IoT tabanlı sürekli su kalitesi izleme ve erken uyarı sistemi.
          Kahramanmaraş Sütçü İmam Üniversitesi Bilgisayar Mühendisliği, BAP destekli lisans araştırma projesi. Araştırmacı Resul Kılınç,
          danışman Doç. Dr. Abdullah Çalışkan.
        </p>
      </header>

      <Section title="Problem">
        <p>
          Alabalık, soğuk ve temiz su isteyen bir türdür. Su sıcaklığının yükselmesi, pH'ın kayması ya da su kaynağına dışarıdan bir
          girdinin karışması balıkta strese, yem tüketiminin düşmesine ve kayıplara yol açabilir. Bu değişimler çoğu zaman saatler içinde
          gelişir.
        </p>
      </Section>

      <Section title="Periyodik ölçümün sınırlılığı">
        <p>
          Küçük ve orta ölçekli tesislerde su genellikle günde bir veya iki kez, elle ölçülür. İki ölçüm arasında başlayan ve biten bir olay
          kayda geçmez; gece yaşanan bir değişim sabah fark edildiğinde etkisi çoktan oluşmuş olabilir. Laboratuvar tipi sürekli ölçüm
          cihazları ise küçük işletmeler için pahalıdır.
        </p>
      </Section>

      <Section title="Sürekli izlemenin katkısı">
        <p>
          Bu proje sıcaklık, pH ve TDS'yi 5–10 saniyede bir ölçer, kaydeder ve değer ayarlanan aralığın dışında kalmaya devam ederse uyarı
          üretir. Böylece olayların ne zaman başladığı, ne kadar sürdüğü ve hangi yönde geliştiği görülebilir. Biriken veri, tesise özgü
          normal değerlerin belirlenmesine de katkı sağlar.
        </p>
      </Section>

      <Section title="Donanım mimarisi ve sensörler">
        <p>
          Bütün bileşenler piyasada kolay bulunan, açık dokümantasyonlu modüllerdir. Elektronik, contalı IP67 kutuda; problar suyun
          içindedir.
        </p>
        <div className="mt-6 overflow-x-auto">
          <table className="w-full min-w-[560px] text-left text-base">
            <caption className="sr-only">Donanım bileşenleri</caption>
            <thead>
              <tr className="border-b border-line text-sm text-mist">
                <th scope="col" className="py-2 pr-4 font-normal">
                  Bileşen
                </th>
                <th scope="col" className="py-2 font-normal">
                  Görev
                </th>
              </tr>
            </thead>
            <tbody>
              {HARDWARE.map(([n, d]) => (
                <tr key={n} className="border-b border-line">
                  <th scope="row" className="py-3 pr-4 align-top font-semibold">
                    {n}
                  </th>
                  <td className="py-3 text-mist">{d}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Section>

      <Section title="Veri akışı">
        <ol className="mt-2 grid gap-3">
          {[
            "Sensörler suyu ölçer; pH ve TDS sinyali ADS1115 üzerinden, sıcaklık dijital hattan okunur.",
            "ESP32-S3 ham gerilimi kalibrasyon katsayılarıyla değere çevirir, TDS'ye sıcaklık düzeltmesi uygular.",
            "Ölçüm JSON paketi olarak TLS'li MQTT (bap/trout/{cihaz}/telemetry) veya HTTPS POST ile gönderilir.",
            "Sunucu paketi doğrular, cihaz anahtarını kontrol eder, yinelenen kayıtları ayıklar ve PostgreSQL'e yazar.",
            "Alarm motoru eşikleri, ihlal süresini ve histerezisi değerlendirir; sonuç tarayıcılara canlı akışla (SSE) iletilir.",
          ].map((s, i) => (
            <li key={i} className="flex gap-4">
              <span className="num grid size-8 shrink-0 place-items-center rounded-full border border-line text-sm text-riffle">
                {i + 1}
              </span>
              <span className="pt-1 text-mist">{s}</span>
            </li>
          ))}
        </ol>
      </Section>

      <Section title="Kalibrasyon yaklaşımı">
        <p>
          pH probu 4,00 ve 7,00 (gerekirse 10,00) tampon çözeltileriyle iki veya üç noktadan kalibre edilir. TDS/EC için bilinen
          iletkenlikte referans çözelti (ör. 1413 µS/cm) kullanılır. Kalibrasyon tarihi ve katsayıları kayıt altına alınır; panel, 30 günden
          eski kalibrasyonlar için hatırlatma gösterir. pH elektrotları zamanla yaşlandığından düzenli kontrol ölçüm güvenilirliği için
          şarttır.
        </p>
      </Section>

      <Section title="Bilimsel sınırlar">
        <ul className="mt-2 grid gap-3 text-mist">
          <li>
            <strong className="text-glacier">Teşhis yoktur.</strong> Sistem izleme ve erken uyarı sağlar; balık sağlığı hakkında karar uzman
            değerlendirmesi gerektirir.
          </li>
          <li>
            <strong className="text-glacier">TDS kirlilik ölçüsü değildir.</strong> Çözünmüş iyonların toplamını tahmin eder. Değişimi
            incelenmesi gereken bir işarettir; nedenini söylemez.
          </li>
          <li>
            <strong className="text-glacier">Eşikler tesise özgüdür.</strong> Varsayılan değerler (sıcaklık için yaklaşık 9–17 °C, pH için
            yaklaşık 6,5–8,0) başlangıç referansıdır. Tesis, su kaynağı, stok yoğunluğu ve uzman görüşüne göre düzenlenmelidir.
          </li>
          <li>
            <strong className="text-glacier">Çözünmüş oksijen (DO) bu sürümde ölçülmez.</strong> Alabalık için çok önemli olan bu parametre,
            maliyet nedeniyle ilk fazın dışında bırakılmıştır. Panel DO değeri göstermez veya tahmin etmez.
          </li>
          <li>
            <strong className="text-glacier">Yapay zekâ kullanılmaz.</strong> Genel durum kural tabanlıdır ve hangi parametrenin, ne kadar
            süreyle, hangi yönde etkilediğini açıkça gösterir.
          </li>
        </ul>
      </Section>

      <Section title="Gelecek çalışmalar">
        <ul className="mt-2 grid gap-x-8 gap-y-3 text-mist sm:grid-cols-2">
          <li>
            <strong className="text-glacier">Çözünmüş oksijen sensörü</strong> ile en kritik parametrenin eklenmesi
          </li>
          <li>
            <strong className="text-glacier">GSM/4G bağlantısı</strong> ile Wi-Fi olmayan sahalarda çalışma
          </li>
          <li>
            <strong className="text-glacier">Güneş paneli veya powerbank</strong> ile şebekeden bağımsız enerji
          </li>
          <li>
            <strong className="text-glacier">Mobil bildirim</strong> ile alarmın telefona anında ulaşması
          </li>
          <li>
            <strong className="text-glacier">Anomali tespiti</strong>: yeterli veri biriktiğinde istatistiksel/öğrenen yöntemler
          </li>
          <li>
            <strong className="text-glacier">Saha doğrulaması</strong>: laboratuvar ölçümleriyle karşılaştırma
          </li>
        </ul>
      </Section>
    </article>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-14 grid grid-cols-1 gap-4 border-t border-line pt-8 md:grid-cols-[minmax(0,0.36fr)_minmax(0,1fr)] md:gap-10">
      <h2 className="text-2xl font-semibold">{title}</h2>
      <div className="prose-water min-w-0 text-[1.05rem] leading-relaxed">{children}</div>
    </section>
  );
}
