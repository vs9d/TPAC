-- VIP: the customer can ask for a second captain for an extra fee the business sets per service.
ALTER TABLE services ADD COLUMN IF NOT EXISTS extra_captain_fee bigint CHECK (extra_captain_fee IS NULL OR extra_captain_fee >= 0);

ALTER TABLE orders ADD COLUMN IF NOT EXISTS captains_needed smallint NOT NULL DEFAULT 1 CHECK (captains_needed IN (1, 2));
ALTER TABLE orders ADD COLUMN IF NOT EXISTS extra_captain_fee bigint NOT NULL DEFAULT 0;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS helper_id uuid REFERENCES captains(id);
ALTER TABLE orders ADD COLUMN IF NOT EXISTS helper_joined_at timestamptz;
ALTER TABLE orders ADD COLUMN IF NOT EXISTS helper_earning bigint;
CREATE INDEX IF NOT EXISTS orders_helper ON orders(helper_id) WHERE helper_id IS NOT NULL;
-- A captain helps on at most one live job at a time.
CREATE UNIQUE INDEX IF NOT EXISTS orders_one_active_per_helper ON orders(helper_id)
  WHERE status IN ('accepted','en_route','arrived','washing') AND helper_id IS NOT NULL;

-- An order can now hold two captains' time: the main captain and the helper.
ALTER TABLE captain_bookings ADD COLUMN IF NOT EXISTS role text NOT NULL DEFAULT 'main' CHECK (role IN ('main','helper'));
ALTER TABLE captain_bookings DROP CONSTRAINT IF EXISTS captain_bookings_order_id_key;
CREATE UNIQUE INDEX IF NOT EXISTS captain_bookings_order_role ON captain_bookings(order_id, role);

-- How the captains' earning is split when two captains worked the job.
INSERT INTO settings(key, value) VALUES ('two_captains', '{"helper_share_percent": 50}') ON CONFLICT (key) DO NOTHING;
