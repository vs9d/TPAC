-- Customers can add a profile photo.
ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar_url text;
