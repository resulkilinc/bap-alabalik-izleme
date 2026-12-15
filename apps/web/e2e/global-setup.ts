import pg from "pg";

/** Her koşu temiz veritabanıyla başlar. */
export default async function globalSetup() {
  const url = process.env.E2E_DATABASE_URL;
  if (!url) return;
  const c = new pg.Client({ connectionString: url });
  await c.connect();
  // Sunucu tabloları açılışta oluşturur; burada yalnızca veriler temizlenir
  await c.query(
    "DO $$ BEGIN IF to_regclass('public.devices') IS NOT NULL THEN TRUNCATE devices, telemetry, alerts, calibrations, settings, rejected_payloads CASCADE; END IF; END $$;",
  );
  await c.end();
}
