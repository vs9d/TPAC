-- mrcar is on Google Play: the landing page's Google Play button opens it (only if no link was set in the control panel).
UPDATE settings SET value = value || '{"android_customer": "https://play.google.com/store/apps/details?id=iq.mrcar.app"}'::jsonb
WHERE key = 'store' AND COALESCE(value->>'android_customer', '') = '';
