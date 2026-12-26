-- Suspicious activity: failed staff logins, wrong login codes, refused permissions, rate limits, forged tokens and callbacks.
CREATE TABLE IF NOT EXISTS security_events (
  id         bigserial PRIMARY KEY,
  kind       text NOT NULL,
  ip         text,
  subject    text,
  path       text,
  detail     jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS security_events_kind_time ON security_events(kind, created_at DESC);
CREATE INDEX IF NOT EXISTS security_events_ip_time ON security_events(ip, created_at DESC);
CREATE INDEX IF NOT EXISTS security_events_subject_time ON security_events(subject, created_at DESC) WHERE subject IS NOT NULL;
