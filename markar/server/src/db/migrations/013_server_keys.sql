-- Keys the server makes for itself (e.g. the web-push VAPID pair when none is configured).
-- Never exposed through settings or any API.
CREATE TABLE IF NOT EXISTS server_keys (
  key        text PRIMARY KEY,
  value      jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
