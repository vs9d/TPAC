-- Every staff alert is written down before it is sent: a failed send (Telegram down, server restarting) is tried
-- again, and the order page can say whether its alert arrived — or why it didn't.
CREATE TABLE IF NOT EXISTS alert_deliveries (
  id          bigserial PRIMARY KEY,
  created_at  timestamptz NOT NULL DEFAULT now(),
  kind        text NOT NULL,
  title       text NOT NULL,
  order_id    uuid,
  channel     text NOT NULL CHECK (channel IN ('telegram','email')),
  target      text NOT NULL DEFAULT '',
  subject     text NOT NULL DEFAULT '',
  html        text NOT NULL DEFAULT '',
  body_text   text NOT NULL DEFAULT '',
  status      text NOT NULL CHECK (status IN ('pending','sent','failed','skipped')),
  reason      text,
  attempts    int NOT NULL DEFAULT 0,
  next_at     timestamptz,
  sent_at     timestamptz
);
CREATE INDEX IF NOT EXISTS alert_deliveries_due ON alert_deliveries (next_at) WHERE status = 'pending';
CREATE INDEX IF NOT EXISTS alert_deliveries_order ON alert_deliveries (order_id) WHERE order_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS alert_deliveries_at ON alert_deliveries (created_at);
