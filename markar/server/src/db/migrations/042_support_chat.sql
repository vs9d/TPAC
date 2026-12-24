-- «تواصل مع الإدارة»: one ongoing conversation per customer with the mrcar team, inside the app.
CREATE TABLE IF NOT EXISTS support_threads (
  user_id    uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  status     text NOT NULL DEFAULT 'open' CHECK (status IN ('open','closed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  last_at    timestamptz NOT NULL DEFAULT now(),
  closed_at  timestamptz
);
CREATE INDEX IF NOT EXISTS support_threads_last ON support_threads (status, last_at DESC);
CREATE TABLE IF NOT EXISTS support_messages (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     uuid NOT NULL REFERENCES support_threads(user_id) ON DELETE CASCADE,
  sender_type text NOT NULL CHECK (sender_type IN ('customer','admin')),
  admin_id    uuid REFERENCES admins(id) ON DELETE SET NULL,
  kind        text NOT NULL CHECK (kind IN ('text','photo')),
  body        text,
  file_path   text,
  mime        text,
  order_id    uuid REFERENCES orders(id) ON DELETE SET NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  read_at     timestamptz
);
CREATE INDEX IF NOT EXISTS support_messages_user ON support_messages (user_id, created_at);
CREATE INDEX IF NOT EXISTS support_messages_unread ON support_messages (user_id, sender_type) WHERE read_at IS NULL;

UPDATE settings SET value = '{"chat_enabled":true,"chat_welcome_ar":"هلا بيك بمركار 👋 اكتب رسالتك، وفريقنا يرد عليك هنا بأقرب وقت.","chat_welcome_en":"Welcome to mrcar 👋 Write to us here and our team will reply as soon as possible."}'::jsonb || value
 WHERE key = 'support';
