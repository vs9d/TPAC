-- Chat between the customer and the captain of an order (open while the job is active, readable afterwards).
CREATE TABLE IF NOT EXISTS order_messages (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id    uuid NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  sender_type text NOT NULL CHECK (sender_type IN ('customer','captain')),
  sender_id   uuid NOT NULL,
  kind        text NOT NULL CHECK (kind IN ('text','quick','location','photo')),
  body        text,
  lat         double precision,
  lng         double precision,
  file_path   text,
  mime        text,
  created_at  timestamptz NOT NULL DEFAULT now(),
  read_at     timestamptz
);
CREATE INDEX IF NOT EXISTS order_messages_order_idx ON order_messages(order_id, created_at);
