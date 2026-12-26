-- How a stopped time looks to customers: 'closed' («مغلق») or 'full' («ممتلئ», the operator takes no more bookings then).
ALTER TABLE booking_blocks ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'closed' CHECK (kind IN ('closed', 'full'));
