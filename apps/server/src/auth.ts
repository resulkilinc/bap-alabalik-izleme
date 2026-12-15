import { createHash, timingSafeEqual } from "node:crypto";

/** Zamanlamaya dayanıklı karşılaştırma (uzunluk bilgisi sızdırmaz). */
export function safeEqual(a: string, b: string): boolean {
  const ha = createHash("sha256").update(a).digest();
  const hb = createHash("sha256").update(b).digest();
  return timingSafeEqual(ha, hb);
}

/** X-Device-Key başlığından cihaz kimliğini bulur; eşleşme yoksa null. */
export function deviceForKey(keys: Map<string, string>, presented: string | undefined): string | null {
  if (!presented || presented.length > 256) return null;
  let found: string | null = null;
  // Tüm anahtarlar denenir (erken çıkış yok)
  for (const [id, key] of keys) if (safeEqual(key, presented)) found = id;
  return found;
}

export function bearer(header: string | undefined): string | null {
  if (!header) return null;
  const m = /^Bearer\s+(.+)$/i.exec(header.trim());
  return m?.[1] ?? null;
}
