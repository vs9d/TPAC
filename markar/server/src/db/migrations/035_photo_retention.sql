-- Car and chat photos are kept on the server's disk for a limited time (0 = keep forever).
UPDATE settings SET value = value || '{"retention_days":60}'::jsonb WHERE key='photos' AND NOT (value ? 'retention_days');
