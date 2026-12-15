import Link from "next/link";
import { Activity, Thermometer, Droplets, Waves } from "lucide-react";
import { SceneHost } from "@/components/three/SceneHost";
import { LiveStrip } from "@/components/home/LiveStrip";
import { DataFlow } from "@/components/home/DataFlow";

export default function HomePage() {
  return (
    <>
      {/* HERO: sualtı sahnesi + proje adı + canlı değer şeridi */}
      <section className="relative isolate flex min-h-[100svh] flex-col justify-end overflow-hidden" aria-labelledby="hero-title">
        <SceneHost />
        <div
          className="pointer-events-none absolute inset-0 bg-[linear-gradient(180deg,rgba(6,23,38,0.55)_0%,transparent_30%,transparent_45%,rgba(6,23,38,0.92)_100%)]"
          aria-hidden
        />
        <div className="relative mx-auto grid w-full max-w-[1440px] gap-8 px-4 pb-24 pt-28 sm:px-6 lg:grid-cols-[minmax(0,1.35fr)_minmax(320px,0.65fr)] lg:items-end lg:pb-16">
          <div className="max-w-3xl text-[#e4f1f3]">
            <p className="mb-4 text-sm text-[#bfd8e0] sm:text-base">Kahramanmaraş Sütçü İmam Üniversitesi, BAP öğrenci araştırma projesi</p>
            <h1 id="hero-title" className="font-display text-4xl font-bold leading-[1.02] tracking-[-0.025em] sm:text-5xl lg:text-6xl">
              Alabalık havuzunun suyu, her beş saniyede bir ölçülür.
            </h1>
            <p className="mt-5 max-w-[56ch] text-lg leading-relaxed text-[#c6dde4]">
              Alabalık yetiştiriciliğinde sıcaklık, pH ve TDS değerlerinin sürekli izlenmesi ve erken uyarı. Düşük maliyetli ESP32 tabanlı
              bir ölçüm istasyonu, verileri canlı olarak bu panele aktarır.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/dashboard" className="btn btn-primary !px-6 text-base" data-testid="cta-dashboard">
                <Activity className="size-5" aria-hidden />
                Canlı paneli aç
              </Link>
              <a href="#nasil-calisir" className="btn btn-ghost !border-[#4b7487] !px-6 text-base !text-[#e4f1f3]">
                Proje nasıl çalışıyor?
              </a>
            </div>
          </div>
          <LiveStrip />
        </div>
      </section>

      {/* VERİ AKIŞI */}
      <section id="nasil-calisir" className="scroll-mt-20 border-b border-line bg-abyss py-20 sm:py-28" aria-labelledby="flow-title">
        <div className="mx-auto max-w-[1440px] px-4 sm:px-6">
          <div className="grid gap-6 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] lg:gap-16">
            <div>
              <h2 id="flow-title" className="text-3xl font-bold sm:text-4xl">
                Probdan ekrana bir saniyeden kısa sürede
              </h2>
            </div>
            <div className="prose-water text-lg">
              <p>
                Geleneksel yöntemde su, günde bir iki kez elle ölçülür. Gece saatlerinde ya da öğle sıcağında başlayan bir değişim, bir
                sonraki ölçüme kadar fark edilmeyebilir. Bu sistem aynı üç parametreyi kesintisiz ölçer ve değer belirlenen aralığın dışında
                kalmaya devam ederse uyarı verir.
              </p>
            </div>
          </div>
          <DataFlow />
        </div>
      </section>

      {/* NEDEN BU ÜÇ PARAMETRE */}
      <section className="py-20 sm:py-28" aria-labelledby="params-title">
        <div className="mx-auto max-w-[1440px] px-4 sm:px-6">
          <h2 id="params-title" className="max-w-3xl text-3xl font-bold sm:text-4xl">
            Neden sıcaklık, pH ve TDS?
          </h2>
          <p className="mt-4 max-w-[64ch] text-lg text-mist">
            Üçü de düşük maliyetli sensörlerle güvenilir biçimde ölçülebilir ve alabalık için stresin erken habercisi olabilen değişimleri
            yakalar. Her biri farklı bir şey anlatır.
          </p>
          <div className="mt-12 grid gap-px overflow-hidden rounded-[var(--radius-card)] border border-line bg-line md:grid-cols-3">
            <ParamExplainer
              icon={<Thermometer className="size-6" aria-hidden />}
              color="#5BC8E8"
              title="Su sıcaklığı"
              range="Başlangıç tercih bandı yaklaşık 9–17 °C"
              body="Alabalık soğuk su balığıdır. Su ısındıkça suyun taşıyabildiği oksijen azalır, balığın oksijen ihtiyacı ise artar. Yaz öğleden sonraları en riskli saatlerdir."
              note="Sıcaklık ayrıca TDS ölçümünün sıcaklık düzeltmesi için kullanılır."
            />
            <ParamExplainer
              icon={<Droplets className="size-6" aria-hidden />}
              color="#7FE0B8"
              title="pH"
              range="Başlangıç güvenli aralığı yaklaşık 6,5–8,0"
              body="Asitlik/bazlık dengesi solungaç dokusunu doğrudan etkiler. pH yükseldikçe amonyağın balık için zehirli olan formunun oranı da artar; bu yüzden ani kaymalar önemlidir."
              note="pH probu düzenli olarak tampon çözeltilerle kalibre edilmelidir."
            />
            <ParamExplainer
              icon={<Waves className="size-6" aria-hidden />}
              color="#E7B86A"
              title="TDS"
              range="Sabit eşik yok, tesisin kendi başlangıç değeri esas alınır"
              body="Suda çözünmüş iyonların iletkenlikten tahmin edilen toplamıdır. Kaynak suyuna karışan bir akıntı, yem veya kimyasal girdisi TDS'de ani bir değişim olarak görülebilir."
              note="TDS tek başına “su kirli” veya “balık hasta” demek değildir."
            />
          </div>
        </div>
      </section>

      {/* BİLİMSEL SINIRLAR */}
      <section className="border-y border-line bg-deep py-20 sm:py-24" aria-labelledby="limits-title">
        <div className="mx-auto grid max-w-[1440px] gap-10 px-4 sm:px-6 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)]">
          <div>
            <h2 id="limits-title" className="text-3xl font-bold sm:text-4xl">
              Bu sistem neyi yapmaz?
            </h2>
            <p className="mt-4 max-w-[48ch] text-lg text-mist">
              Sınırları açıkça yazmak, ölçülen değerlere güvenilebilmesi için gereklidir.
            </p>
          </div>
          <ul className="grid gap-x-10 gap-y-7 sm:grid-cols-2">
            <Limit title="Teşhis koymaz">
              Sistem izleme ve erken uyarı aracıdır. Balık sağlığı hakkında karar, uzman değerlendirmesi ile verilir.
            </Limit>
            <Limit title="Çözünmüş oksijeni ölçmez">
              Bu sürümde DO sensörü yoktur. Oksijen, alabalık için en kritik parametrelerden biridir ve gelecek çalışmalar arasındadır.
            </Limit>
            <Limit title="TDS'yi kirlilik olarak yorumlamaz">
              TDS'deki değişim incelenmesi gereken bir sinyaldir; neyin değiştiğini tek başına söylemez.
            </Limit>
            <Limit title="Evrensel eşik dayatmaz">
              Varsayılan eşikler başlangıç referansıdır. Tesis, su kaynağı ve stok yoğunluğuna göre ayarlanmalıdır.
            </Limit>
          </ul>
        </div>
      </section>

      {/* PROJE BİLGİSİ */}
      <section className="py-20 sm:py-24" aria-labelledby="project-title">
        <div className="mx-auto grid max-w-[1440px] gap-10 px-4 sm:px-6 md:grid-cols-2">
          <div>
            <h2 id="project-title" className="text-3xl font-bold">
              Proje
            </h2>
            <p className="mt-4 max-w-[60ch] text-lg text-mist">
              Kahramanmaraş alabalık yetiştiriciliğinde düşük maliyetli IoT tabanlı sürekli su kalitesi izleme ve erken uyarı sistemi.
            </p>
            <Link href="/about" className="btn btn-ghost mt-6">
              Donanım ve yöntemi incele
            </Link>
          </div>
          <dl className="grid grid-cols-[auto_1fr] gap-x-8 gap-y-4 self-start text-base">
            <dt className="text-mist">Kurum</dt>
            <dd>Kahramanmaraş Sütçü İmam Üniversitesi</dd>
            <dt className="text-mist">Bölüm</dt>
            <dd>Bilgisayar Mühendisliği</dd>
            <dt className="text-mist">Destek</dt>
            <dd>BAP Lisans Araştırma Projesi (LAP)</dd>
            <dt className="text-mist">Araştırmacı</dt>
            <dd>Resul Kılınç</dd>
            <dt className="text-mist">Danışman</dt>
            <dd>Doç. Dr. Abdullah Çalışkan</dd>
          </dl>
        </div>
      </section>
    </>
  );
}

function ParamExplainer({
  icon,
  color,
  title,
  range,
  body,
  note,
}: {
  icon: React.ReactNode;
  color: string;
  title: string;
  range: string;
  body: string;
  note: string;
}) {
  return (
    <article className="flex flex-col gap-4 bg-deep p-6 sm:p-8">
      <span
        className="grid size-11 place-items-center rounded-full"
        style={{ color, background: `color-mix(in oklab, ${color} 14%, transparent)` }}
      >
        {icon}
      </span>
      <h3 className="text-2xl font-semibold">{title}</h3>
      <p className="text-sm font-semibold" style={{ color }}>
        {range}
      </p>
      <p className="text-mist">{body}</p>
      <p className="mt-auto border-t border-line pt-4 text-sm text-glacier">{note}</p>
    </article>
  );
}

function Limit({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <li className="border-l-2 border-riffle pl-4">
      <h3 className="text-lg font-semibold">{title}</h3>
      <p className="mt-1 text-mist">{children}</p>
    </li>
  );
}
