-- Store links shown on the website's landing page (mrcariq.app). Editable in the control panel: System settings, App stores.
INSERT INTO settings(key, value) VALUES ('store', '{
  "ios_customer": "",
  "android_customer": "https://play.google.com/store/apps/details?id=iq.mrcar.app",
  "ios_captain": "https://apps.apple.com/app/id6845300166",
  "android_captain": "https://play.google.com/store/apps/details?id=iq.mrcar.captain"
}') ON CONFLICT (key) DO NOTHING;
