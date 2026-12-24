-- The orders summary sent to staff once a day (Telegram and/or email), at an hour set in «إشعارات الإدارة».
CREATE TABLE IF NOT EXISTS daily_summaries (
  day     date PRIMARY KEY,
  sent_at timestamptz NOT NULL DEFAULT now()
);
UPDATE settings SET value = '{"summary_hour":0}'::jsonb || value WHERE key = 'alerts';
