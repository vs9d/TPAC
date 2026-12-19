-- Stamp card: every N paid washes earn the next wash free (default: 4 washes, the 5th is free).
ALTER TABLE users ADD COLUMN IF NOT EXISTS stamps int NOT NULL DEFAULT 0;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS stamped boolean NOT NULL DEFAULT false;

ALTER TABLE wash_credits DROP CONSTRAINT IF EXISTS wash_credits_source_check;
ALTER TABLE wash_credits ADD CONSTRAINT wash_credits_source_check CHECK (source IN ('gift','loyalty','admin','package','wheel','stamps'));

INSERT INTO settings(key, value) VALUES ('stamps', jsonb_build_object(
  'enabled', true,
  'washes_needed', 4,
  'service_id', (SELECT id FROM services WHERE kind='main' AND is_active ORDER BY sort, id LIMIT 1),
  'expiry_days', 60
)) ON CONFLICT (key) DO NOTHING;
