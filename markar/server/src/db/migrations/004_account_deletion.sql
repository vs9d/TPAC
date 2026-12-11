-- Customers can delete their account from inside the app (App Store requirement).
-- The row is kept (orders and the money ledger reference it) but anonymised and marked deleted.
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_status_check;
ALTER TABLE users ADD CONSTRAINT users_status_check CHECK (status IN ('active','suspended','deleted'));
ALTER TABLE users ADD COLUMN IF NOT EXISTS deleted_at timestamptz;
