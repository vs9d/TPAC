-- Links an admin account to a customer phone number so the admin can unlock
-- the control panel from inside the customer app (after entering the admin password).
ALTER TABLE admins ADD COLUMN IF NOT EXISTS phone text;
CREATE UNIQUE INDEX IF NOT EXISTS admins_phone ON admins(phone) WHERE phone IS NOT NULL;

-- Customer-facing seed text must never mention the back office.
UPDATE content_pages SET body_ar='مسودة — تُستكمل بعد المراجعة القانونية.', body_en='Draft — to be completed after legal review.'
 WHERE key='terms' AND body_ar='مسودة — تُستكمل من لوحة الإدارة بعد المراجعة القانونية.';
