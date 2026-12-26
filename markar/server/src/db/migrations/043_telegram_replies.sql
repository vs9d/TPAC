-- Answering customers from Telegram: a reply to a customer-message alert goes back to that customer in the app.
ALTER TABLE alert_deliveries ADD COLUMN IF NOT EXISTS support_user uuid; -- the customer whose message this alert carries
ALTER TABLE alert_deliveries ADD COLUMN IF NOT EXISTS photo text;        -- a photo sent along (private upload file name)
ALTER TABLE support_messages ADD COLUMN IF NOT EXISTS staff_name text;   -- who answered from Telegram (no control panel account)

-- Which customer each Telegram message is about. Staff replies are kept here too, so one delivered twice is sent once.
CREATE TABLE IF NOT EXISTS telegram_links (
  chat_id    text   NOT NULL,
  message_id bigint NOT NULL,
  user_id    uuid   NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (chat_id, message_id)
);
CREATE INDEX IF NOT EXISTS telegram_links_user ON telegram_links (user_id);
-- Chats that wrote to the bot or added it, for «دوّر على المحادثات».
CREATE TABLE IF NOT EXISTS telegram_chats (
  chat_id text PRIMARY KEY,
  title   text NOT NULL DEFAULT '',
  type    text NOT NULL DEFAULT '',
  last_at timestamptz NOT NULL DEFAULT now()
);
UPDATE settings SET value = '{"telegram_replies":true}'::jsonb || value WHERE key = 'alerts';
