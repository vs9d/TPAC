-- iPhone Live Activities (lock screen / Dynamic Island order tracking).
--  kind 'activity': the update token of one order's activity on one phone
--  kind 'start'   : a phone's push-to-start token (iOS 17.2+), so the server can start the activity when a captain accepts
CREATE TABLE IF NOT EXISTS live_activity_tokens (
  id         bigserial PRIMARY KEY,
  kind       text NOT NULL CHECK (kind IN ('activity','start')),
  token      text NOT NULL,
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  order_id   uuid REFERENCES orders(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (kind, token)
);
CREATE INDEX IF NOT EXISTS live_activity_tokens_order ON live_activity_tokens(order_id) WHERE kind = 'activity';
CREATE INDEX IF NOT EXISTS live_activity_tokens_user ON live_activity_tokens(user_id) WHERE kind = 'start';

-- orders the server already started remotely (push-to-start is sent once per order)
CREATE TABLE IF NOT EXISTS live_activity_started (
  order_id   uuid PRIMARY KEY REFERENCES orders(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- a per-phone key the app uses to send its Live Activity tokens while the web app is not running (only the hash is kept)
CREATE TABLE IF NOT EXISTS live_activity_devices (
  key_hash   text PRIMARY KEY,
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);
