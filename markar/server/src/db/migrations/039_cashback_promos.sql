-- Cashback promo codes: the customer pays the wash in full, and after the wash is
-- finished and an admin confirms it, the cashback goes into their wallet.
ALTER TABLE promo_codes ADD COLUMN IF NOT EXISTS reward text NOT NULL DEFAULT 'discount';
DO $$ BEGIN
  ALTER TABLE promo_codes ADD CONSTRAINT promo_codes_reward_check CHECK (reward IN ('discount','cashback'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

CREATE TABLE IF NOT EXISTS cashbacks (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id    uuid NOT NULL UNIQUE REFERENCES orders(id) ON DELETE CASCADE,
  user_id     uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  promo_id    int REFERENCES promo_codes(id) ON DELETE SET NULL,
  amount      bigint NOT NULL CHECK (amount > 0),
  status      text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','ready','approved','rejected','cancelled')),
  note        text,
  created_at  timestamptz NOT NULL DEFAULT now(),
  ready_at    timestamptz,
  decided_at  timestamptz,
  decided_by  uuid REFERENCES admins(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS cashbacks_status ON cashbacks(status, created_at DESC);
CREATE INDEX IF NOT EXISTS cashbacks_user ON cashbacks(user_id, created_at DESC);
