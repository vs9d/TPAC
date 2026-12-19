-- Wheel of fortune: a free daily spin for customers. The server picks the prize (weighted), grants it and records it.
CREATE TABLE IF NOT EXISTS wheel_prizes (
  id            serial PRIMARY KEY,
  label_ar      text NOT NULL,
  label_en      text NOT NULL,
  kind          text NOT NULL CHECK (kind IN ('wash','percent','wallet','points','none')),
  value         numeric(12,2) NOT NULL DEFAULT 0,   -- percent off, IQD of wallet credit, or points
  max_discount  bigint,                             -- cap for a percent prize
  service_id    int REFERENCES services(id),        -- the free wash
  weight        int NOT NULL DEFAULT 1 CHECK (weight >= 0),
  daily_limit   int CHECK (daily_limit IS NULL OR daily_limit >= 0),
  color         text NOT NULL DEFAULT '#FECA02',
  sort          int NOT NULL DEFAULT 0,
  is_active     boolean NOT NULL DEFAULT true,
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS wheel_spins (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES users(id),
  spin_day    date NOT NULL,                        -- Baghdad calendar day: one spin per customer per day
  prize_id    int REFERENCES wheel_prizes(id),
  kind        text NOT NULL,
  label_ar    text NOT NULL,
  label_en    text NOT NULL,
  value       numeric(12,2) NOT NULL DEFAULT 0,
  promo_id    int REFERENCES promo_codes(id),
  credit_id   uuid REFERENCES wash_credits(id),
  created_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, spin_day)
);
CREATE INDEX IF NOT EXISTS wheel_spins_day ON wheel_spins(spin_day, prize_id);

-- A discount won on the wheel is a promo code that only its winner can use.
ALTER TABLE promo_codes ADD COLUMN IF NOT EXISTS owner_user_id uuid REFERENCES users(id);
ALTER TABLE wash_credits DROP CONSTRAINT IF EXISTS wash_credits_source_check;
ALTER TABLE wash_credits ADD CONSTRAINT wash_credits_source_check CHECK (source IN ('gift','loyalty','admin','package','wheel'));

INSERT INTO settings(key, value) VALUES ('wheel', '{"enabled": false, "expiry_days": 7}') ON CONFLICT (key) DO NOTHING;

INSERT INTO wheel_prizes(label_ar, label_en, kind, value, max_discount, service_id, weight, daily_limit, color, sort)
SELECT * FROM (VALUES
  ('غسلة مجانية', 'Free wash', 'wash', 0, NULL::bigint, (SELECT id FROM services WHERE key='exterior'), 2, 3, '#FECA02', 1),
  ('حظ أوفر', 'Better luck', 'none', 0, NULL, NULL::int, 12, NULL::int, '#1F2A30', 2),
  ('خصم 20%', '20% off', 'percent', 20, 10000, NULL, 10, NULL, '#14B8A6', 3),
  ('25 نقطة', '25 points', 'points', 25, NULL, NULL, 20, NULL, '#FECA02', 4),
  ('حظ أوفر', 'Better luck', 'none', 0, NULL, NULL, 11, NULL, '#1F2A30', 5),
  ('خصم 10%', '10% off', 'percent', 10, 5000, NULL, 22, NULL, '#14B8A6', 6),
  ('2,000 د.ع رصيد', '2,000 IQD credit', 'wallet', 2000, NULL, NULL, 12, 30, '#FECA02', 7),
  ('حظ أوفر', 'Better luck', 'none', 0, NULL, NULL, 11, NULL, '#1F2A30', 8)
) AS v(label_ar, label_en, kind, value, max_discount, service_id, weight, daily_limit, color, sort)
WHERE NOT EXISTS (SELECT 1 FROM wheel_prizes);
