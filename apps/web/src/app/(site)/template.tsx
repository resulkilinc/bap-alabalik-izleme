"use client";

import { motion, useReducedMotion } from "framer-motion";

/** Sayfa geçişi: kısa, yumuşak opaklık geçişi (hareket azaltmada kapalı). */
export default function Template({ children }: { children: React.ReactNode }) {
  const reduced = useReducedMotion();
  return (
    <motion.div
      initial={reduced ? false : { opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.28, ease: [0.22, 0.8, 0.26, 1] }}
    >
      {children}
    </motion.div>
  );
}
