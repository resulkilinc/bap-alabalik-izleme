import type { Metadata, Viewport } from "next";
import "./globals.css";
import { StoreBoot } from "@/components/StoreBoot";

export const metadata: Metadata = {
  title: {
    default: "Alabalık Su Kalitesi İzleme | KSÜ BAP",
    template: "%s | Alabalık Su Kalitesi İzleme",
  },
  description:
    "Kahramanmaraş alabalık yetiştiriciliğinde sıcaklık, pH ve TDS değerlerinin düşük maliyetli IoT ile sürekli izlenmesi ve erken uyarı.",
  applicationName: "Alabalık Su Kalitesi İzleme",
  authors: [{ name: "Resul Kılınç" }],
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: "#061726" },
    { media: "(prefers-color-scheme: light)", color: "#eaf3f6" },
  ],
};

/** Tema, boyama öncesi uygulanır (yanıp sönme olmaz). */
const themeScript = `try{var t=localStorage.getItem("bap.theme");document.documentElement.dataset.theme=t==="light"?"light":"dark"}catch(e){document.documentElement.dataset.theme="dark"}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="tr" data-theme="dark" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
        {[
          "schibsted-grotesk-latin-wght-normal",
          "atkinson-hyperlegible-next-latin-wght-normal",
          "schibsted-grotesk-latin-ext-wght-normal",
          "atkinson-hyperlegible-next-latin-ext-wght-normal",
        ].map((f) => (
          <link key={f} rel="preload" href={`/fonts/${f}.woff2`} as="font" type="font/woff2" crossOrigin="anonymous" />
        ))}
      </head>
      <body className="bg-abyss text-glacier antialiased">
        <a
          href="#icerik"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:rounded-lg focus:bg-riffle focus:px-4 focus:py-2 focus:text-on-accent"
        >
          İçeriğe geç
        </a>
        <StoreBoot />
        {children}
      </body>
    </html>
  );
}
