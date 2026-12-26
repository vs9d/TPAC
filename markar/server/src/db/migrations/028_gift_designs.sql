-- Gift cards: the sender picks a designed card (thanks, birthday, eid, ...) that the recipient sees.
ALTER TABLE gifts ADD COLUMN IF NOT EXISTS design text NOT NULL DEFAULT 'classic';
