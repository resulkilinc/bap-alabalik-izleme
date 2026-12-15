import Link from "next/link";

export default function NotFound() {
  return (
    <main id="icerik" className="grid min-h-[100svh] place-items-center px-6 text-center">
      <div>
        <p className="num text-6xl font-bold text-riffle">404</p>
        <h1 className="mt-4 text-2xl font-semibold">Bu sayfa bulunamadı</h1>
        <p className="mt-2 text-mist">Adres yanlış yazılmış ya da sayfa taşınmış olabilir.</p>
        <Link href="/dashboard" className="btn btn-primary mt-6">
          Canlı panele dön
        </Link>
      </div>
    </main>
  );
}
