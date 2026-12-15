"use client";

import { RadioTower } from "lucide-react";
import { store } from "@/lib/store";

/** Gerçek veri modunda henüz cihaz/veri yoksa: ne yapılacağını söyleyen boş durum. */
export function EmptyDevice() {
  return (
    <section className="surface grid place-items-center gap-4 px-6 py-14 text-center" data-testid="empty-device">
      <RadioTower className="size-10 text-riffle" aria-hidden />
      <div>
        <h2 className="text-xl font-semibold">Cihazdan henüz veri gelmedi</h2>
        <p className="mx-auto mt-2 max-w-[56ch] text-mist">
          ESP32 açıldığında Wi-Fi'ye bağlanıp her 5–10 saniyede bir ölçüm gönderir. Cihazın aynı ağda olduğunu ve sunucu adresi ile cihaz
          anahtarının doğru girildiğini kontrol edin. İlk ölçüm geldiğinde bu ekran kendiliğinden güncellenir.
        </p>
      </div>
      <button type="button" className="btn btn-ghost" onClick={() => store.setMode("demo")}>
        Demo veriyle incele
      </button>
    </section>
  );
}
