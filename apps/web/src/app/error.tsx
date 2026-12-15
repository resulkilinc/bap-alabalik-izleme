"use client";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <main id="icerik" className="grid min-h-[70svh] place-items-center px-6 text-center">
      <div className="max-w-md">
        <h1 className="text-2xl font-semibold">Sayfa yüklenirken bir hata oluştu</h1>
        <p className="mt-2 text-mist">Veriler korunuyor. Sayfayı yeniden deneyin; sorun sürerse sunucu kayıtlarını kontrol edin.</p>
        {error.digest && <p className="num mt-2 text-xs text-mist">Hata kodu: {error.digest}</p>}
        <button type="button" className="btn btn-primary mt-6" onClick={reset}>
          Yeniden dene
        </button>
      </div>
    </main>
  );
}
