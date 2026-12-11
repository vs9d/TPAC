-- «طلب للعائلة»: several of the customer's cars in one order. Each car is its own order; the cars are split
-- across the number of captains the customer chose («lanes»). A lane's captain washes its cars one after another.
CREATE TABLE IF NOT EXISTS order_groups (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  captains    smallint NOT NULL CHECK (captains BETWEEN 1 AND 10),
  cars        smallint NOT NULL CHECK (cars BETWEEN 1 AND 20),
  scheduled_at timestamptz,
  client_key  text,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS order_groups_client_key ON order_groups(user_id, client_key) WHERE client_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS order_groups_user ON order_groups(user_id, created_at DESC);

ALTER TABLE orders ADD COLUMN IF NOT EXISTS group_id uuid REFERENCES order_groups(id);
ALTER TABLE orders ADD COLUMN IF NOT EXISTS group_lane smallint;   -- which captain (1..captains)
ALTER TABLE orders ADD COLUMN IF NOT EXISTS group_seq smallint;    -- the car's turn with that captain (1 = first)
CREATE INDEX IF NOT EXISTS orders_group ON orders(group_id, group_lane, group_seq) WHERE group_id IS NOT NULL;

-- The business sets the fee of each captain: captain_fees[0] = the first captain, [1] = the second, ...
INSERT INTO settings(key, value) VALUES ('family', '{"enabled": false, "max_cars": 6, "max_captains": 3, "captain_fees": [0, 5000, 5000]}')
ON CONFLICT (key) DO NOTHING;
