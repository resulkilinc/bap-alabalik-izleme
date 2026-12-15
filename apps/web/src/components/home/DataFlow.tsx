"use client";

import { motion, useInView, useReducedMotion } from "framer-motion";
import { useRef } from "react";
import { Cpu, Database, Gauge, MonitorSmartphone, Wifi } from "lucide-react";

const STEPS = [
  {
    Icon: Gauge,
    title: "Sensörler",
    body: "Sıcaklık probu, pH elektrodu ve TDS probu havuz suyuna daldırılır. pH ve TDS sinyali 16 bit ADS1115 ile okunur.",
  },
  {
    Icon: Cpu,
    title: "ESP32-S3",
    body: "Ölçümleri kalibrasyon katsayılarıyla değere çevirir, OLED ekranda gösterir, 5–10 saniyede bir paketler.",
  },
  {
    Icon: Wifi,
    title: "Wi-Fi ve MQTT",
    body: "Paket TLS ile şifrelenmiş MQTT ya da HTTPS üzerinden gönderilir. Bağlantı koparsa cihaz kendiliğinden yeniden bağlanır.",
  },
  {
    Icon: Database,
    title: "Sunucu ve veritabanı",
    body: "Gelen veri doğrulanır, yinelenen kayıtlar ayıklanır, PostgreSQL'e yazılır ve alarm motorundan geçer.",
  },
  {
    Icon: MonitorSmartphone,
    title: "Web paneli",
    body: "Yeni ölçüm bir saniyeden kısa sürede panelde görünür. Eşik dışı durum sürerse uyarı oluşur.",
  },
] as const;

/** Ölçümden uyarıya veri akışı. Gerçek bir sıra olduğu için adımlar numaralıdır. */
export function DataFlow() {
  const ref = useRef<HTMLOListElement>(null);
  const inView = useInView(ref, { once: true, margin: "-15% 0px" });
  const reduced = useReducedMotion();
  return (
    <div className="relative mt-14">
      {/* Akış çizgisi ve üzerinde ilerleyen veri paketi (masaüstü) */}
      <div className="absolute left-[5%] right-[5%] top-[27px] hidden h-px bg-line lg:block" aria-hidden>
        {!reduced && inView && (
          <motion.span
            className="absolute -top-[3px] size-[7px] rounded-full bg-riffle shadow-[0_0_12px_var(--c-riffle)]"
            initial={{ left: "0%", opacity: 0 }}
            animate={{ left: ["0%", "100%"], opacity: [0, 1, 1, 0] }}
            transition={{ duration: 4.2, ease: "easeInOut", repeat: Infinity, repeatDelay: 1.4, times: [0, 0.08, 0.92, 1] }}
          />
        )}
      </div>
      <ol ref={ref} className="relative grid gap-8 sm:grid-cols-2 lg:grid-cols-5 lg:gap-6">
        {STEPS.map(({ Icon, title, body }, i) => (
          <motion.li
            key={title}
            className="relative flex gap-4 lg:flex-col"
            initial={reduced ? false : { opacity: 0, y: 12 }}
            animate={inView ? { opacity: 1, y: 0 } : undefined}
            transition={{ delay: 0.12 * i, duration: 0.5, ease: [0.22, 0.8, 0.26, 1] }}
          >
            <span className="relative z-10 grid size-14 shrink-0 place-items-center rounded-full border border-line bg-deep text-riffle">
              <Icon className="size-6" aria-hidden />
            </span>
            <div>
              <h3 className="text-lg font-semibold">
                <span className="num mr-2 text-mist">{i + 1}</span>
                {title}
              </h3>
              <p className="mt-1.5 text-mist">{body}</p>
            </div>
          </motion.li>
        ))}
      </ol>
    </div>
  );
}
