-- The apps are not on Google Play yet: the landing page shows "Coming soon on Google Play" until the links are set again
-- in the control panel (System settings, App stores).
UPDATE settings SET value = value || '{"android_customer": "", "android_captain": ""}'::jsonb
WHERE key = 'store'
  AND value->>'android_customer' IN ('', 'https://play.google.com/store/apps/details?id=iq.mrcar.app')
  AND value->>'android_captain' IN ('', 'https://play.google.com/store/apps/details?id=iq.mrcar.captain');
