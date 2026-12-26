-- «الإحصائيات»: what customers did in the app and where they stopped (unsupported area, out of hours, a full
-- slot, a failed payment...). Orders, payments, sign-ups and login codes already have their own tables; this
-- one holds only what nothing else records. A person is the signed-in customer, or else a random id the app
-- keeps on the phone (no name, no phone number).
CREATE TABLE IF NOT EXISTS app_events (
  id        bigserial PRIMARY KEY,
  at        timestamptz NOT NULL DEFAULT now(),
  name      text NOT NULL,
  app       text NOT NULL DEFAULT 'customer',
  user_id   uuid REFERENCES users(id) ON DELETE SET NULL,
  device    text,
  platform  text,
  props     jsonb NOT NULL DEFAULT '{}'::jsonb,
  lat       double precision,
  lng       double precision
);
CREATE INDEX IF NOT EXISTS app_events_at ON app_events(at);
CREATE INDEX IF NOT EXISTS app_events_name_at ON app_events(name, at);
CREATE INDEX IF NOT EXISTS app_events_user ON app_events(user_id) WHERE user_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS app_events_device ON app_events(device) WHERE device IS NOT NULL;

INSERT INTO settings(key, value) VALUES ('analytics', '{"enabled": true, "retention_days": 180}'::jsonb) ON CONFLICT (key) DO NOTHING;
