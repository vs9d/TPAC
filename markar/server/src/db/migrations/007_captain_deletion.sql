-- Captains can delete their account from inside the app (App Store requirement).
-- The row is kept (orders and the money ledger reference it) but anonymised and marked deleted.
ALTER TABLE captains DROP CONSTRAINT IF EXISTS captains_status_check;
ALTER TABLE captains ADD CONSTRAINT captains_status_check CHECK (status IN ('pending_review','active','suspended','deleted'));
ALTER TABLE captains ADD COLUMN IF NOT EXISTS deleted_at timestamptz;
