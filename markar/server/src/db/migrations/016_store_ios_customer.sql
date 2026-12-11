-- mrcar is live on the App Store: fill its link on the landing page unless one was set in the control panel.
UPDATE settings SET value = jsonb_set(value, '{ios_customer}', '"https://apps.apple.com/iq/app/id6844781273"')
WHERE key = 'store' AND coalesce(value->>'ios_customer', '') = '';
