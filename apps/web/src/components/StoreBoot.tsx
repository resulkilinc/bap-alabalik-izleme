"use client";

import { useStartStore } from "@/lib/hooks";

/** Veri deposunu uygulama genelinde bir kez başlatır. */
export function StoreBoot() {
  useStartStore();
  return null;
}
