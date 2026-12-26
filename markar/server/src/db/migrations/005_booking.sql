-- Scheduled bookings, captain time slots, zone-pool dispatch, before/after photos, native push tokens.
CREATE EXTENSION IF NOT EXISTS btree_gist;

-- Orders: an optional appointment. A scheduled order waits in 'scheduled' until shortly before its time.
ALTER TABLE orders DROP CONSTRAINT IF EXISTS orders_status_check;
ALTER TABLE orders ADD CONSTRAINT orders_status_check CHECK (status IN (
  'awaiting_payment','scheduled','received','searching','no_captain','accepted',
  'en_route','arrived','washing','completed','closed','cancelled'));
ALTER TABLE orders ADD COLUMN IF NOT EXISTS scheduled_at timestamptz;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS duration_min int;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS pool_until timestamptz;   -- zone-pool window (all zone captains see it)
ALTER TABLE orders ADD COLUMN IF NOT EXISTS late_alerted_at timestamptz;
CREATE INDEX IF NOT EXISTS orders_scheduled ON orders(scheduled_at) WHERE status = 'scheduled';

-- Every block of a captain's time: scheduled appointments and on-demand jobs in progress.
-- The exclusion constraint makes double-booking a captain impossible, even for simultaneous requests.
CREATE TABLE IF NOT EXISTS captain_bookings (
  id          bigserial PRIMARY KEY,
  order_id    uuid NOT NULL UNIQUE REFERENCES orders(id) ON DELETE CASCADE,
  captain_id  uuid NOT NULL REFERENCES captains(id) ON DELETE CASCADE,
  during      tstzrange NOT NULL,
  kind        text NOT NULL DEFAULT 'scheduled' CHECK (kind IN ('scheduled','on_demand')),
  created_at  timestamptz NOT NULL DEFAULT now(),
  EXCLUDE USING gist (captain_id WITH =, during WITH &&)
);
CREATE INDEX IF NOT EXISTS captain_bookings_during ON captain_bookings USING gist (during);

-- Times the operator closed for bookings (a whole day or a range of hours, everywhere or in one zone).
CREATE TABLE IF NOT EXISTS booking_blocks (
  id          serial PRIMARY KEY,
  day         date NOT NULL,
  start_time  time,            -- null = whole day
  end_time    time,
  zone_id     int REFERENCES zones(id) ON DELETE CASCADE,
  reason      text,
  created_by  uuid REFERENCES admins(id),
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS booking_blocks_day ON booking_blocks(day);

-- Optional photos of the car before and after the wash.
CREATE TABLE IF NOT EXISTS order_photos (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id    uuid NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  kind        text NOT NULL CHECK (kind IN ('before','after')),
  file_path   text NOT NULL,
  mime        text,
  captain_id  uuid REFERENCES captains(id),
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS order_photos_order ON order_photos(order_id, created_at);

-- Device tokens for native push (APNs on iPhone, FCM on Android).
CREATE TABLE IF NOT EXISTS native_push_tokens (
  id            bigserial PRIMARY KEY,
  subject_type  text NOT NULL CHECK (subject_type IN ('customer','captain','admin')),
  subject_id    uuid NOT NULL,
  platform      text NOT NULL CHECK (platform IN ('ios','android')),
  app           text NOT NULL CHECK (app IN ('customer','captain')),
  token         text NOT NULL UNIQUE,
  created_at    timestamptz NOT NULL DEFAULT now(),
  last_seen_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS native_push_subject ON native_push_tokens(subject_type, subject_id);

-- Captains choose their work areas while registering (approved by the operator).
ALTER TABLE captains ADD COLUMN IF NOT EXISTS requested_zone_ids int[] NOT NULL DEFAULT '{}';

INSERT INTO settings(key, value) VALUES
  ('booking', '{"enabled":true,"days_ahead":7,"slot_min":30,"lead_min":60,"buffer_min":15,"start_lead_min":45,
                "hours":{"0":[["08:00","20:00"]],"1":[["08:00","20:00"]],"2":[["08:00","20:00"]],"3":[["08:00","20:00"]],"4":[["08:00","20:00"]],"5":[["08:00","20:00"]],"6":[["08:00","20:00"]]},
                "break_from":"","break_to":"","customer_change_until_min":120,"customer_cancel_until_min":60,"late_alert_min":10}'),
  ('photos', '{"enabled":true,"show_to_customer":true}'),
  ('sounds', '{"enabled":true,"new_order":"chime","important":"alert","new_order_url":"","important_url":""}')
ON CONFLICT (key) DO NOTHING;

UPDATE settings SET value = '{"mode":"nearest"}'::jsonb || value WHERE key = 'dispatch' AND NOT value ? 'mode';
