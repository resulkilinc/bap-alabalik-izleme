/** Özgün işaret: tek çizgiyle çizilmiş alabalık silueti + su çizgisi. Kurum logosu kullanılmaz. */
export function TroutMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 24" className={className} aria-hidden fill="none">
      <path
        d="M3 12c5-6.5 14-8 22-4.5l6-4.5-1.6 7.2L37 12l-7.6 1.8L31 21l-6-4.5C17 20 8 18.5 3 12Z"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path d="M8 12.6c5 1.6 11 1.6 17-.6" stroke="var(--c-trout)" strokeWidth="1.6" strokeLinecap="round" />
      <circle cx="8.6" cy="10.6" r="1.1" fill="currentColor" />
    </svg>
  );
}

export function Wordmark() {
  return (
    <span className="flex items-center gap-2.5 text-glacier">
      <TroutMark className="h-6 w-10 text-riffle" />
      <span className="flex flex-col leading-none">
        <span className="font-display text-[0.98rem] font-bold tracking-tight">Alabalık İzleme</span>
        <span className="mt-1 text-[0.72rem] text-mist">KSÜ BAP araştırma projesi</span>
      </span>
    </span>
  );
}
