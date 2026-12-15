import Link from "next/link";

export function Footer() {
  return (
    <footer className="border-t border-line pb-24 pt-10 lg:pb-10">
      <div className="mx-auto grid max-w-[1440px] gap-6 px-4 text-sm text-mist sm:px-6 md:grid-cols-[1.4fr_1fr_1fr]">
        <div>
          <p className="font-display text-base font-semibold text-glacier">Alabalık yetiştiriciliğinde IoT tabanlı su kalitesi izleme</p>
          <p className="mt-2 max-w-[60ch]">
            Kahramanmaraş Sütçü İmam Üniversitesi, Bilgisayar Mühendisliği. BAP destekli lisans araştırma projesi. Araştırmacı Resul Kılınç,
            danışman Doç. Dr. Abdullah Çalışkan.
          </p>
        </div>
        <div>
          <p className="font-semibold text-glacier">Sayfalar</p>
          <ul className="mt-2 grid grid-cols-2 gap-1 md:grid-cols-1">
            <li>
              <Link className="hover:text-glacier" href="/dashboard">
                Canlı panel
              </Link>
            </li>
            <li>
              <Link className="hover:text-glacier" href="/history">
                Geçmiş veriler
              </Link>
            </li>
            <li>
              <Link className="hover:text-glacier" href="/alerts">
                Alarm geçmişi
              </Link>
            </li>
            <li>
              <Link className="hover:text-glacier" href="/presentation">
                Sunum modu
              </Link>
            </li>
          </ul>
        </div>
        <div>
          <p className="font-semibold text-glacier">Kapsam notu</p>
          <p className="mt-2">Sistem izleme ve erken uyarı sağlar, teşhis koymaz. Çözünmüş oksijen bu sürümde ölçülmez.</p>
        </div>
      </div>
    </footer>
  );
}
