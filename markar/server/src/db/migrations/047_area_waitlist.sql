-- «بلّغني إذا وصلتوا لمنطقتي»: places outside the service area whose customers asked to be told once it is covered.
CREATE TABLE area_waitlist (
  id           bigserial PRIMARY KEY,
  user_id      uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  lat          double precision NOT NULL,
  lng          double precision NOT NULL,
  created_at   timestamptz NOT NULL DEFAULT now(),
  notified_at  timestamptz
);
CREATE INDEX area_waitlist_waiting_ix ON area_waitlist(lat, lng) WHERE notified_at IS NULL;
CREATE INDEX area_waitlist_user_ix ON area_waitlist(user_id);
