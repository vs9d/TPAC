-- Smart wash reminder: the app learns how often each customer washes and, when it's time again, sends
-- «صارلها 10 أيام، نغسلها باچر؟» with a one-tap rebook of the last wash.
ALTER TABLE users ADD COLUMN IF NOT EXISTS wash_reminders boolean NOT NULL DEFAULT true;  -- the customer can turn it off

CREATE TABLE IF NOT EXISTS wash_reminders (
  id            bigserial PRIMARY KEY,
  user_id       uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  last_order_id uuid NOT NULL REFERENCES orders(id) ON DELETE CASCADE,  -- the wash it follows (one reminder per wash)
  interval_days smallint NOT NULL,   -- the customer's rhythm when it was sent
  days_since    smallint NOT NULL,
  learned       boolean NOT NULL,    -- from their own history (true) or the default (false)
  sent_at       timestamptz NOT NULL DEFAULT now(),
  opened_at     timestamptz
);
CREATE UNIQUE INDEX IF NOT EXISTS wash_reminders_once ON wash_reminders(user_id, last_order_id);
CREATE INDEX IF NOT EXISTS wash_reminders_sent ON wash_reminders(sent_at DESC);

INSERT INTO settings(key, value) VALUES ('reminders', '{"enabled": false, "default_days": 10, "min_days": 5, "max_days": 30, "hour_from": 10, "hour_to": 20,
  "title_ar": "سيارتك تشتاقلنا 🚗", "body_ar": "صارلها {days} يوم من آخر غسلة. نغسلها باچر؟",
  "title_en": "Your car misses us 🚗", "body_en": "It''s been {days} days since its last wash. Shall we wash it tomorrow?"}')
ON CONFLICT (key) DO NOTHING;
