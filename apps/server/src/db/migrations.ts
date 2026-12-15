/**
 * Veritabanı göçleri (sırayla, bir kez uygulanır). Kaynak koda gömülüdür;
 * derlenmiş sunucu ek dosya gerektirmez. Yeni değişiklik için listeye yeni bir öğe ekleyin.
 */
export const MIGRATIONS: { name: string; sql: string }[] = [
  {
    name: "0001_init",
    sql: `
CREATE TABLE IF NOT EXISTS devices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  device_code text NOT NULL UNIQUE,
  name text NOT NULL,
  location text,
  firmware_version text,
  last_seen_at timestamptz,
  status text NOT NULL DEFAULT 'unknown',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS telemetry (
  id bigserial PRIMARY KEY,
  device_id uuid NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
  ts timestamptz NOT NULL,
  temperature_c double precision,
  ph double precision,
  tds_ppm double precision,
  ec_us_cm double precision,
  rssi integer,
  battery_v double precision,
  sequence bigint,
  sensor_status jsonb,
  source text NOT NULL,
  raw_payload jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT telemetry_device_ts_unique UNIQUE (device_id, ts)
);
CREATE INDEX IF NOT EXISTS telemetry_device_ts_idx ON telemetry (device_id, ts DESC);
CREATE INDEX IF NOT EXISTS telemetry_device_seq_idx ON telemetry (device_id, sequence) WHERE sequence IS NOT NULL;

CREATE TABLE IF NOT EXISTS alerts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  device_id uuid NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
  parameter text NOT NULL,
  severity text NOT NULL,
  measured_value double precision,
  lower_threshold double precision,
  upper_threshold double precision,
  started_at timestamptz NOT NULL,
  ended_at timestamptz,
  acknowledged_at timestamptz,
  message text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS alerts_device_started_idx ON alerts (device_id, started_at DESC);
CREATE INDEX IF NOT EXISTS alerts_open_idx ON alerts (device_id) WHERE ended_at IS NULL;

CREATE TABLE IF NOT EXISTS calibrations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  device_id uuid NOT NULL REFERENCES devices(id) ON DELETE CASCADE,
  sensor_type text NOT NULL,
  performed_at timestamptz NOT NULL,
  reference_value double precision,
  raw_value double precision,
  coefficient_data jsonb,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS calibrations_device_idx ON calibrations (device_id, performed_at DESC);

CREATE TABLE IF NOT EXISTS settings (
  device_id uuid PRIMARY KEY REFERENCES devices(id) ON DELETE CASCADE,
  temperature_min double precision NOT NULL,
  temperature_max double precision NOT NULL,
  temperature_critical_min double precision NOT NULL,
  temperature_critical_max double precision NOT NULL,
  temperature_hysteresis double precision NOT NULL,
  ph_min double precision NOT NULL,
  ph_max double precision NOT NULL,
  ph_critical_min double precision NOT NULL,
  ph_critical_max double precision NOT NULL,
  ph_hysteresis double precision NOT NULL,
  tds_baseline double precision,
  tds_change_warning_percent double precision NOT NULL,
  tds_change_critical_percent double precision NOT NULL,
  tds_sudden_change_percent double precision NOT NULL,
  tds_hysteresis_percent double precision NOT NULL,
  stale_after_seconds integer NOT NULL,
  offline_after_seconds integer NOT NULL,
  alarm_persist_seconds integer NOT NULL,
  alarm_clear_seconds integer NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS rejected_payloads (
  id bigserial PRIMARY KEY,
  received_at timestamptz NOT NULL DEFAULT now(),
  source text NOT NULL,
  device_hint text,
  reason text NOT NULL,
  payload text
);
CREATE INDEX IF NOT EXISTS rejected_received_idx ON rejected_payloads (received_at DESC);
`,
  },
];
