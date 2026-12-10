-- Chat safety: either person can report a message to the mrcar team, or block the other person from messaging them.
ALTER TABLE order_messages ADD COLUMN IF NOT EXISTS reported_at timestamptz;
ALTER TABLE order_messages ADD COLUMN IF NOT EXISTS report_reason text;
CREATE TABLE IF NOT EXISTS chat_blocks (
  blocker_type text NOT NULL CHECK (blocker_type IN ('customer','captain')),
  blocker_id   uuid NOT NULL,
  blocked_id   uuid NOT NULL,
  created_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (blocker_id, blocked_id)
);
