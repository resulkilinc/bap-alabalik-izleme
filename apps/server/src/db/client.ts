import { mkdirSync } from "node:fs";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { MIGRATIONS } from "./migrations";
import { schema } from "./schema";

export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

export interface DbHandle {
  db: Db;
  kind: "postgres" | "pglite";
  /** Ham SQL (parametreli) — yalnızca sabit SQL + $1.. parametreleriyle kullanılır */
  query: <T = Record<string, unknown>>(text: string, params?: unknown[]) => Promise<T[]>;
  ping: () => Promise<boolean>;
  close: () => Promise<void>;
}

async function migrate(exec: (sql: string) => Promise<void>, query: (t: string, p?: unknown[]) => Promise<unknown[]>) {
  await exec(`CREATE TABLE IF NOT EXISTS _migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())`);
  const done = new Set(((await query(`SELECT name FROM _migrations`)) as { name: string }[]).map((r) => r.name));
  for (const m of MIGRATIONS) {
    if (done.has(m.name)) continue;
    await exec(`BEGIN;\n${m.sql}\nINSERT INTO _migrations (name) VALUES ('${m.name.replace(/'/g, "")}');\nCOMMIT;`);
  }
}

/**
 * DATABASE_URL varsa PostgreSQL (node-postgres havuzu), yoksa yerel gömülü PGlite.
 * PGlite yalnızca geliştirme/test kolaylığı içindir; üretimde PostgreSQL zorunludur.
 */
export async function openDatabase(opts: { url?: string; ssl?: boolean; pgliteDir?: string; inMemory?: boolean }): Promise<DbHandle> {
  if (opts.url) {
    const { Pool } = await import("pg");
    const { drizzle } = await import("drizzle-orm/node-postgres");
    const pool = new Pool({ connectionString: opts.url, max: 10, ssl: opts.ssl ? { rejectUnauthorized: true } : undefined });
    const query = async <T>(text: string, params?: unknown[]) => (await pool.query(text, params as unknown[])).rows as T[];
    await migrate(async (s) => void (await pool.query(s)), query);
    const db = drizzle(pool, { schema }) as unknown as Db;
    return {
      db,
      kind: "postgres",
      query,
      ping: async () => {
        try {
          await pool.query("SELECT 1");
          return true;
        } catch {
          return false;
        }
      },
      close: () => pool.end(),
    };
  }
  const { PGlite } = await import("@electric-sql/pglite");
  const { drizzle } = await import("drizzle-orm/pglite");
  let dataDir: string | undefined;
  if (!opts.inMemory) {
    dataDir = opts.pgliteDir ?? "./data/pglite";
    mkdirSync(dataDir, { recursive: true });
  }
  const pg = dataDir ? new PGlite(dataDir) : new PGlite();
  await pg.waitReady;
  const query = async <T>(text: string, params?: unknown[]) => (await pg.query<T>(text, params as unknown[])).rows;
  await migrate(async (s) => void (await pg.exec(s)), query);
  const db = drizzle(pg, { schema }) as unknown as Db;
  return {
    db,
    kind: "pglite",
    query,
    ping: async () => {
      try {
        await pg.query("SELECT 1");
        return true;
      } catch {
        return false;
      }
    },
    close: () => pg.close(),
  };
}
