-- A customer thanks the captain with one sticker for each finished wash they rated 4 or 5 stars.
CREATE TABLE IF NOT EXISTS captain_thanks (
  order_id   uuid PRIMARY KEY REFERENCES orders(id) ON DELETE CASCADE,
  captain_id uuid NOT NULL REFERENCES captains(id) ON DELETE CASCADE,
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  sticker    text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  seen_at    timestamptz
);
CREATE INDEX IF NOT EXISTS captain_thanks_captain ON captain_thanks(captain_id, created_at DESC);
INSERT INTO settings(key, value) VALUES ('thanks', '{"enabled": true}'::jsonb) ON CONFLICT (key) DO NOTHING;
