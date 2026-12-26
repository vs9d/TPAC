-- Captains the operator wants online in each zone (shown on the availability page as "short" when below target).
UPDATE settings SET value = value || '{"zone_min":{}}'::jsonb WHERE key='booking' AND NOT (value ? 'zone_min');
