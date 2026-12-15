/** localStorage/sessionStorage bazı ortamlarda (gizli sekme, gömülü görünüm) hata fırlatabilir. */
function wrap(kind: "local" | "session") {
  const get = (): Storage | null => {
    try {
      return typeof window === "undefined" ? null : kind === "local" ? window.localStorage : window.sessionStorage;
    } catch {
      return null;
    }
  };
  return {
    get(key: string): string | null {
      try {
        return get()?.getItem(key) ?? null;
      } catch {
        return null;
      }
    },
    set(key: string, value: string) {
      try {
        get()?.setItem(key, value);
      } catch {
        /* yok say */
      }
    },
    remove(key: string) {
      try {
        get()?.removeItem(key);
      } catch {
        /* yok say */
      }
    },
  };
}

export const safeStorage = wrap("local");
export const sessionStore = wrap("session");
