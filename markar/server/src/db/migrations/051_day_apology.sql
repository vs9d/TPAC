-- Staff called off a day's bookings: one apology (and one personal discount code) per customer per day.
CREATE TABLE IF NOT EXISTS booking_apologies (
  day        date NOT NULL,
  user_id    uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  promo_id   int REFERENCES promo_codes(id) ON DELETE SET NULL,
  admin_id   uuid REFERENCES admins(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (day, user_id)
);
